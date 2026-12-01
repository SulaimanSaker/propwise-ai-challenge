import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, AssistantRequirements, AssistantRun, FollowUpAction, LeadDetail, ProposedAction } from '../lib/api';
import { formatAed, formatDateTime } from '../lib/format';

interface Props {
  lead: LeadDetail;
  token: string;
  timeZone: string;
  /** Called after an approval created a task, so the Tasks list can reload. */
  onTaskCreated: () => void;
  onUnauthorized: () => void;
}

const STATUS_LABEL: Record<ProposedAction['status'], string> = {
  pending_approval: 'Waiting for your approval',
  approved: 'Approved',
  rejected: 'Rejected',
};

function budgetText(budget: AssistantRequirements['budgetAed']): string | null {
  if (budget.min !== null && budget.max !== null) return `${formatAed(budget.min)} – ${formatAed(budget.max)}`;
  if (budget.max !== null) return `up to ${formatAed(budget.max)}`;
  if (budget.min !== null) return `from ${formatAed(budget.min)}`;
  return null;
}

function requirementRows(requirements: AssistantRequirements): Array<[string, string]> {
  const rows: Array<[string, string | null]> = [
    ['Intent', requirements.intent === 'unknown' ? null : requirements.intent],
    ['Areas', requirements.locations.join(', ') || null],
    ['Bedrooms', requirements.bedrooms === null ? null : requirements.bedrooms === 0 ? 'Studio' : String(requirements.bedrooms)],
    ['Type', requirements.propertyType],
    ['Budget', budgetText(requirements.budgetAed)],
    ['Preferences', requirements.preferences.join(', ') || null],
  ];
  return rows.filter((row): row is [string, string] => row[1] !== null);
}

function Button({ label, onPress, disabled, primary }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, primary ? styles.buttonPrimary : styles.buttonSecondary, disabled && styles.buttonDisabled]}
    >
      <Text style={primary ? styles.buttonPrimaryText : styles.buttonSecondaryText}>{label}</Text>
    </Pressable>
  );
}

function FollowUp({
  action,
  timeZone,
  busy,
  onDecide,
}: {
  action: FollowUpAction;
  timeZone: string;
  busy: boolean;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  return (
    <View style={styles.followUp}>
      <Text style={styles.strong}>{action.task.title}</Text>
      <Text style={styles.small}>{action.task.dueAt ? `Due ${formatDateTime(action.task.dueAt, timeZone)}` : 'No due date'}</Text>
      {action.task.notes && <Text style={styles.body}>{action.task.notes}</Text>}
      {action.needsClarification && <Text style={styles.warning}>Date unclear: {action.needsClarification}</Text>}
      {action.status === 'pending_approval' ? (
        <View style={styles.row}>
          <Button label="Approve" primary disabled={busy} onPress={() => onDecide('approve')} />
          <Button label="Reject" disabled={busy} onPress={() => onDecide('reject')} />
        </View>
      ) : (
        <Text style={styles.small}>{STATUS_LABEL[action.status]}</Text>
      )}
    </View>
  );
}

/** The AI assistant card: the lead's latest analysis, a button to run a new one, and approval of the follow-up. */
export function AssistantPanel({ lead, token, timeZone, onTaskCreated, onUnauthorized }: Props) {
  const [run, setRun] = useState<AssistantRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const hasInbound = lead.messages.some((message) => message.direction === 'inbound');

  const fail = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) return onUnauthorized();
      setError(err instanceof Error ? err.message : 'Something went wrong');
    },
    [onUnauthorized],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listRuns(token, lead.id)
      .then((runs) => !cancelled && setRun(runs[0] ?? null))
      .catch((err) => !cancelled && fail(err))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token, lead.id, fail]);

  async function start() {
    setStarting(true);
    setError(null);
    setWarnings([]);
    try {
      setRun(await api.startRun(token, lead.id));
    } catch (err) {
      fail(err);
    } finally {
      setStarting(false);
    }
  }

  async function decide(action: ProposedAction, decision: 'approve' | 'reject') {
    if (!run) return;
    setBusyAction(action.id);
    setError(null);
    try {
      const result = await api.decideAction(token, lead.id, run.id, action.id, decision);
      setRun({ ...run, proposedActions: run.proposedActions.map((item) => (item.id === action.id ? result.action : item)) });
      setWarnings(result.warnings ?? []);
      if (decision === 'approve' && result.task) onTaskCreated();
    } catch (err) {
      fail(err);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>AI assistant</Text>
        <Button
          label={starting ? 'Analysing…' : run ? 'Analyse again' : 'Analyse latest message'}
          primary
          disabled={!hasInbound || starting}
          onPress={start}
        />
      </View>

      {starting && (
        <View style={styles.row}>
          <ActivityIndicator />
          <Text style={styles.muted}>Reading the message and searching listings…</Text>
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      {loading && <ActivityIndicator />}
      {!loading && !run && !starting && <Text style={styles.muted}>No analysis yet. Nothing is saved until you approve it.</Text>}

      {run && !starting && (
        <View style={styles.result}>
          <Text style={styles.small}>
            {run.trigger === 'whatsapp' ? 'Started by WhatsApp' : 'Started by you'} · {formatDateTime(run.createdAt, timeZone)}
          </Text>

          {run.status === 'running' && <Text style={styles.muted}>The assistant is working on this lead…</Text>}

          {run.status === 'failed' && (
            <View style={styles.failed}>
              <Text style={styles.failedTitle}>The analysis failed.</Text>
              <Text style={styles.failedBody}>{run.error}</Text>
              <Text style={styles.failedBody}>This is an error, not a search result: try again.</Text>
            </View>
          )}

          {run.status === 'completed' && (
            <>
              <Text style={styles.heading}>What the lead wants</Text>
              {requirementRows(run.requirements).length === 0 ? (
                <Text style={styles.muted}>No requirements stated yet.</Text>
              ) : (
                requirementRows(run.requirements).map(([label, value]) => (
                  <Text key={label} style={styles.body}>
                    <Text style={styles.muted}>{label}: </Text>
                    {value}
                  </Text>
                ))
              )}

              <Text style={styles.heading}>Summary</Text>
              <Text style={styles.body}>{run.summary}</Text>

              <Text style={styles.heading}>Recommended listings</Text>
              {run.recommendations.length === 0 && <Text style={styles.muted}>Nothing fits.</Text>}
              {run.recommendations.map((item, index) => (
                <View key={item.propertyId} style={styles.listing}>
                  <Text style={styles.strong}>
                    {index + 1}. {item.reference} · {item.title}
                  </Text>
                  <Text style={styles.small}>
                    {formatAed(item.priceAed)} · {item.grossYieldPct === null ? 'yield unknown' : `${item.grossYieldPct}% gross yield`}
                  </Text>
                  <Text style={styles.body}>{item.reason}</Text>
                </View>
              ))}

              <Text style={styles.heading}>Proposed follow-up</Text>
              {run.proposedActions.length === 0 && <Text style={styles.muted}>Nothing to propose.</Text>}
              {run.proposedActions.map((action) =>
                action.type === 'create_follow_up_task' ? (
                  <FollowUp
                    key={action.id}
                    action={action}
                    timeZone={timeZone}
                    busy={busyAction === action.id}
                    onDecide={(decision) => decide(action, decision)}
                  />
                ) : null,
              )}
              {warnings.map((warning) => (
                <Text key={warning} style={styles.warning}>
                  {warning}
                </Text>
              ))}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, backgroundColor: '#ffffff', padding: 16, gap: 8, borderWidth: 1, borderColor: '#e5e7eb' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontWeight: '600', fontSize: 16, color: '#111827' },
  result: { gap: 6 },
  heading: { marginTop: 8, fontWeight: '600', color: '#111827' },
  body: { color: '#374151' },
  strong: { fontWeight: '600', color: '#111827' },
  small: { fontSize: 12, color: '#6b7280' },
  muted: { color: '#6b7280' },
  error: { color: '#dc2626' },
  warning: { marginTop: 4, padding: 6, borderRadius: 6, backgroundColor: '#fffbeb', color: '#92400e' },
  listing: { gap: 2, marginTop: 4 },
  followUp: { gap: 4, borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, padding: 10 },
  failed: { padding: 10, borderRadius: 8, backgroundColor: '#fef2f2', gap: 4 },
  failedTitle: { fontWeight: '600', color: '#991b1b' },
  failedBody: { color: '#991b1b' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  button: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  buttonPrimary: { backgroundColor: '#111827' },
  buttonSecondary: { borderWidth: 1, borderColor: '#d1d5db' },
  buttonDisabled: { opacity: 0.4 },
  buttonPrimaryText: { color: '#ffffff', fontWeight: '500' },
  buttonSecondaryText: { color: '#111827', fontWeight: '500' },
});
