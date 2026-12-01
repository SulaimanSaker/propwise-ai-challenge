'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, AssistantRequirements, AssistantRun, FollowUpAction, LeadDetail, ProposedAction } from '@/lib/api';
import { formatAed, formatDateTime } from '@/lib/format';

interface Props {
  lead: LeadDetail;
  token: string;
  timeZone: string;
  /** Called after an approval created a task, so the Tasks list can reload. */
  onTaskCreated: () => void;
  /** Errors the page handles itself (e.g. 401: log out). */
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

function Requirements({ requirements }: { requirements: AssistantRequirements }) {
  const rows: Array<[string, string | null]> = [
    ['Intent', requirements.intent === 'unknown' ? null : requirements.intent],
    ['Areas', requirements.locations.join(', ') || null],
    ['Bedrooms', requirements.bedrooms === null ? null : requirements.bedrooms === 0 ? 'Studio' : String(requirements.bedrooms)],
    ['Type', requirements.propertyType],
    ['Budget', budgetText(requirements.budgetAed)],
    ['Preferences', requirements.preferences.join(', ') || null],
  ];
  const known = rows.filter((row): row is [string, string] => row[1] !== null);
  if (known.length === 0) return <p className="text-sm text-gray-500">No requirements stated yet.</p>;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {known.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-gray-500">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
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
    <div className="rounded-lg border border-gray-200 p-3 text-sm">
      <p className="font-medium">{action.task.title}</p>
      <p className="text-xs text-gray-500">
        {action.task.dueAt ? `Due ${formatDateTime(action.task.dueAt, timeZone)}` : 'No due date'}
      </p>
      {action.task.notes && <p className="mt-1 text-gray-700">{action.task.notes}</p>}
      {action.needsClarification && (
        <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-amber-800">Date unclear: {action.needsClarification}</p>
      )}
      {action.status === 'pending_approval' ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide('approve')}
            className="rounded-md bg-gray-900 px-3 py-1.5 text-white disabled:opacity-40"
          >
            Approve
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide('reject')}
            className="rounded-md px-3 py-1.5 ring-1 ring-gray-300 disabled:opacity-40"
          >
            Reject
          </button>
        </div>
      ) : (
        <p className="mt-2 text-xs font-medium text-gray-600">{STATUS_LABEL[action.status]}</p>
      )}
    </div>
  );
}

/** The AI assistant: analyse the lead's latest message, show what it found, and approve or reject its follow-up. */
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
      setRun({
        ...run,
        proposedActions: run.proposedActions.map((item) => (item.id === action.id ? result.action : item)),
      });
      setWarnings(result.warnings ?? []);
      if (decision === 'approve' && result.task) onTaskCreated();
    } catch (err) {
      fail(err);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <section className="rounded-xl bg-white p-4 ring-1 ring-gray-200" aria-label="AI assistant">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">AI assistant</h2>
        <button
          type="button"
          onClick={start}
          disabled={!hasInbound || starting}
          title={hasInbound ? undefined : 'This lead has not sent a message yet'}
          className="rounded-md bg-gray-900 px-3 py-2 text-sm text-white disabled:opacity-40"
        >
          {starting ? 'Analysing…' : run ? 'Analyse again' : 'Analyse latest message'}
        </button>
      </div>

      {starting && <p className="mt-3 text-sm text-gray-500">Reading the message and searching listings. This can take up to a minute.</p>}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {loading && <p className="mt-3 text-sm text-gray-500">Loading…</p>}
      {!loading && !run && !starting && (
        <p className="mt-3 text-sm text-gray-500">No analysis yet. Nothing is saved until you approve it.</p>
      )}

      {run && !starting && (
        <div className="mt-4 space-y-4">
          <p className="text-xs text-gray-500">
            {run.trigger === 'whatsapp' ? 'Started by WhatsApp' : 'Started by you'} · {formatDateTime(run.createdAt, timeZone)}
          </p>

          {run.status === 'running' && <p className="text-sm text-gray-600">The assistant is working on this lead…</p>}

          {run.status === 'failed' && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
              <p className="font-medium">The analysis failed.</p>
              <p className="mt-1">{run.error}</p>
              <p className="mt-1 text-red-700">This is an error, not a search result: try again.</p>
            </div>
          )}

          {run.status === 'completed' && (
            <>
              <div>
                <h3 className="mb-1 text-sm font-semibold">What the lead wants</h3>
                <Requirements requirements={run.requirements} />
              </div>

              <div>
                <h3 className="mb-1 text-sm font-semibold">Summary</h3>
                <p className="text-sm text-gray-700">{run.summary}</p>
              </div>

              <div>
                <h3 className="mb-1 text-sm font-semibold">Recommended listings</h3>
                {run.recommendations.length === 0 ? (
                  <p className="text-sm text-gray-500">Nothing fits.</p>
                ) : (
                  <ol className="space-y-2">
                    {run.recommendations.map((item, index) => (
                      <li key={item.propertyId} className="text-sm">
                        <p className="font-medium">
                          {index + 1}. {item.reference} · {item.title}
                        </p>
                        <p className="text-xs text-gray-500">
                          {formatAed(item.priceAed)} · {item.grossYieldPct === null ? 'yield unknown' : `${item.grossYieldPct}% gross yield`}
                        </p>
                        <p className="text-gray-700">{item.reason}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div>
                <h3 className="mb-1 text-sm font-semibold">Proposed follow-up</h3>
                {run.proposedActions.length === 0 && <p className="text-sm text-gray-500">Nothing to propose.</p>}
                <div className="space-y-2">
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
                </div>
                {warnings.map((warning) => (
                  <p key={warning} className="mt-2 rounded bg-amber-50 px-2 py-1 text-sm text-amber-800">
                    {warning}
                  </p>
                ))}
              </div>
            </>
          )}

          {run.trace.length > 0 && (
            <details className="text-xs text-gray-600">
              <summary className="cursor-pointer">Tool calls ({run.trace.length})</summary>
              <ul className="mt-2 space-y-1">
                {run.trace.map((entry, index) => (
                  <li key={index} className="font-mono">
                    {entry.tool} {JSON.stringify(entry.input)} → {entry.error ? `error: ${entry.error}` : 'ok'} ({entry.durationMs} ms)
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
