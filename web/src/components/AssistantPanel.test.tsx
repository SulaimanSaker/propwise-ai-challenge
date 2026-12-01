import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { api, ApiError, AssistantRun, LeadDetail } from '@/lib/api';
import { AssistantPanel } from './AssistantPanel';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { listRuns: vi.fn(), startRun: vi.fn(), decideAction: vi.fn() } };
});
const mocked = vi.mocked(api);

const lead: LeadDetail = {
  id: 'lead-1',
  name: 'Karim Mansour',
  phone: null,
  email: null,
  source: 'whatsapp',
  status: 'new',
  notes: null,
  assignedAgent: null,
  createdAt: '2026-10-15T10:00:00.000Z',
  updatedAt: '2026-10-15T10:00:00.000Z',
  messageCount: 1,
  messages: [
    { id: 'm1', leadId: 'lead-1', direction: 'inbound', channel: 'whatsapp', body: 'A 2-bed in the Marina?', sentAt: '2026-10-15T08:00:00.000Z' },
  ],
};

const followUp = {
  id: 'a1',
  type: 'create_follow_up_task' as const,
  status: 'pending_approval' as const,
  task: { title: 'Call Karim', notes: 'Send the shortlist', dueAt: '2026-10-16T10:00:00+04:00' },
  needsClarification: null,
};

const completed: AssistantRun = {
  id: 'run-1',
  leadId: 'lead-1',
  messageId: 'm1',
  messageIds: ['m1'],
  trigger: 'manual',
  status: 'completed',
  requirements: {
    locations: ['Dubai Marina'],
    bedrooms: 2,
    budgetAed: { min: null, max: 2_000_000 },
    propertyType: 'apartment',
    intent: 'buy',
    preferences: ['good rental yield'],
  },
  recommendations: [
    { propertyId: 'p1', reason: 'Best yield.', reference: 'MBR-1001', title: 'Marina Gate 1', priceAed: 2_050_000, grossYieldPct: 7.32 },
    { propertyId: 'p2', reason: 'No rent estimate yet.', reference: 'MBR-1022', title: 'Marina Quays', priceAed: 2_099_000, grossYieldPct: null },
  ],
  summary: 'Karim wants a 2-bed in the Marina.',
  priceChecks: [],
  proposedActions: [followUp],
  trace: [{ tool: 'search_properties', input: { area: 'Dubai Marina' }, output: {}, durationMs: 12 }],
  createdAt: '2026-10-15T08:01:00.000Z',
};

function renderPanel(overrides: Partial<Parameters<typeof AssistantPanel>[0]> = {}) {
  const props = { lead, token: 't', timeZone: 'Asia/Dubai', onTaskCreated: vi.fn(), onUnauthorized: vi.fn(), ...overrides };
  render(<AssistantPanel {...props} />);
  return props;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('AssistantPanel', () => {
  it('shows the latest run: requirements, ranked listings, summary and the follow-up in Dubai time', async () => {
    mocked.listRuns.mockResolvedValue([completed]);
    renderPanel();

    expect(await screen.findByText('Karim wants a 2-bed in the Marina.')).toBeInTheDocument();
    expect(screen.getByText('Dubai Marina')).toBeInTheDocument();
    expect(screen.getByText('up to AED 2,000,000')).toBeInTheDocument();
    expect(screen.getByText('1. MBR-1001 · Marina Gate 1')).toBeInTheDocument();
    expect(screen.getByText('AED 2,050,000 · 7.32% gross yield')).toBeInTheDocument();
    expect(screen.getByText('AED 2,099,000 · yield unknown')).toBeInTheDocument();
    expect(screen.getByText('Due 16 Oct, 10:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });

  it('starts an analysis and shows the result', async () => {
    mocked.listRuns.mockResolvedValue([]);
    mocked.startRun.mockResolvedValue(completed);
    renderPanel();

    expect(await screen.findByText(/No analysis yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Analyse latest message' }));
    expect(screen.getByRole('button', { name: 'Analysing…' })).toBeDisabled();
    expect(await screen.findByText('Karim wants a 2-bed in the Marina.')).toBeInTheDocument();
    expect(mocked.startRun).toHaveBeenCalledWith('t', 'lead-1');
  });

  it('approving reloads the tasks and shows the decision', async () => {
    mocked.listRuns.mockResolvedValue([completed]);
    mocked.decideAction.mockResolvedValue({
      action: { ...followUp, status: 'approved' },
      task: { id: 'task-1', leadId: 'lead-1', title: 'Call Karim', notes: null, dueAt: null, status: 'open', createdBy: { id: 'a', name: 'Sara' }, createdAt: '' },
      warnings: ['MBR-1001 is no longer available.'],
    });
    const props = renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.getByText('MBR-1001 is no longer available.')).toBeInTheDocument();
    expect(props.onTaskCreated).toHaveBeenCalledTimes(1);
    expect(mocked.decideAction).toHaveBeenCalledWith('t', 'lead-1', 'run-1', 'a1', 'approve');
  });

  it('rejecting creates no task', async () => {
    mocked.listRuns.mockResolvedValue([completed]);
    mocked.decideAction.mockResolvedValue({ action: { ...followUp, status: 'rejected' } });
    const props = renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    expect(await screen.findByText('Rejected')).toBeInTheDocument();
    expect(props.onTaskCreated).not.toHaveBeenCalled();
  });

  it('shows a failed run as an error, not as "nothing fits"', async () => {
    mocked.listRuns.mockResolvedValue([
      { ...completed, status: 'failed', error: 'The model call failed: 529 Overloaded', recommendations: [], proposedActions: [] },
    ]);
    renderPanel();

    expect(await screen.findByText('The analysis failed.')).toBeInTheDocument();
    expect(screen.getByText('The model call failed: 529 Overloaded')).toBeInTheDocument();
    expect(screen.queryByText('Nothing fits.')).not.toBeInTheDocument();
  });

  it('shows an unclear date as a question', async () => {
    mocked.listRuns.mockResolvedValue([
      { ...completed, proposedActions: [{ ...followUp, task: { ...followUp.task, dueAt: null }, needsClarification: '"Soon" names no day.' }] },
    ]);
    renderPanel();
    expect(await screen.findByText('Date unclear: "Soon" names no day.')).toBeInTheDocument();
    expect(screen.getByText('No due date')).toBeInTheDocument();
  });

  it('shows the API’s message when a run is already in progress, and logs out on 401', async () => {
    mocked.listRuns.mockResolvedValue([]);
    mocked.startRun.mockRejectedValueOnce(new ApiError(409, 'The assistant is already working on this lead.'));
    const props = renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse latest message' }));
    expect(await screen.findByText('The assistant is already working on this lead.')).toBeInTheDocument();

    mocked.startRun.mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));
    fireEvent.click(screen.getByRole('button', { name: 'Analyse latest message' }));
    await waitFor(() => expect(props.onUnauthorized).toHaveBeenCalled());
  });

  it('cannot start without a message from the lead', async () => {
    mocked.listRuns.mockResolvedValue([]);
    renderPanel({ lead: { ...lead, messages: [] } });
    expect(await screen.findByRole('button', { name: 'Analyse latest message' })).toBeDisabled();
  });
});
