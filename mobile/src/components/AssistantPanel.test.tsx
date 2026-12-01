import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { api, ApiError, AssistantRun, LeadDetail } from '../lib/api';
import { AssistantPanel } from './AssistantPanel';

jest.mock('../lib/api', () => {
  const actual = jest.requireActual('../lib/api');
  return { ...actual, api: { listRuns: jest.fn(), startRun: jest.fn(), decideAction: jest.fn() } };
});
const mocked = api as jest.Mocked<typeof api>;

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
  task: { title: 'Call Karim', notes: null, dueAt: '2026-10-16T10:00:00+04:00' },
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
    preferences: [],
  },
  recommendations: [
    { propertyId: 'p1', reason: 'Best yield.', reference: 'MBR-1001', title: 'Marina Gate 1', priceAed: 2_050_000, grossYieldPct: 7.32 },
  ],
  summary: 'Karim wants a 2-bed in the Marina.',
  priceChecks: [],
  proposedActions: [followUp],
  trace: [],
  createdAt: '2026-10-15T08:01:00.000Z',
};

async function renderPanel(overrides: Partial<Parameters<typeof AssistantPanel>[0]> = {}) {
  const props = { lead, token: 't', timeZone: 'Asia/Dubai', onTaskCreated: jest.fn(), onUnauthorized: jest.fn(), ...overrides };
  await render(<AssistantPanel {...props} />);
  return props;
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('AssistantPanel (mobile)', () => {
  it('shows the latest run with the listings and the follow-up in Dubai time', async () => {
    mocked.listRuns.mockResolvedValue([completed]);
    await renderPanel();

    expect(await screen.findByText('Karim wants a 2-bed in the Marina.')).toBeTruthy();
    expect(screen.getByText('1. MBR-1001 · Marina Gate 1')).toBeTruthy();
    expect(screen.getByText('AED 2,050,000 · 7.32% gross yield')).toBeTruthy();
    expect(screen.getByText('Due 16 Oct, 10:00')).toBeTruthy();
  });

  it('starts an analysis', async () => {
    mocked.listRuns.mockResolvedValue([]);
    mocked.startRun.mockResolvedValue(completed);
    await renderPanel();

    await fireEvent.press(await screen.findByRole('button', { name: 'Analyse latest message' }));
    expect(await screen.findByText('Karim wants a 2-bed in the Marina.')).toBeTruthy();
    expect(mocked.startRun).toHaveBeenCalledWith('t', 'lead-1');
  });

  it('approves the follow-up and reloads the tasks', async () => {
    mocked.listRuns.mockResolvedValue([completed]);
    mocked.decideAction.mockResolvedValue({
      action: { ...followUp, status: 'approved' },
      task: { id: 'task-1', leadId: 'lead-1', title: 'Call Karim', notes: null, dueAt: null, status: 'open', createdBy: { id: 'a', name: 'Sara' }, createdAt: '' },
      warnings: [],
    });
    const props = await renderPanel();

    await fireEvent.press(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Approved')).toBeTruthy();
    expect(props.onTaskCreated).toHaveBeenCalledTimes(1);
  });

  it('rejects without creating a task', async () => {
    mocked.listRuns.mockResolvedValue([completed]);
    mocked.decideAction.mockResolvedValue({ action: { ...followUp, status: 'rejected' } });
    const props = await renderPanel();

    await fireEvent.press(await screen.findByRole('button', { name: 'Reject' }));
    expect(await screen.findByText('Rejected')).toBeTruthy();
    expect(props.onTaskCreated).not.toHaveBeenCalled();
  });

  it('shows a failed run as an error, not as "nothing fits"', async () => {
    mocked.listRuns.mockResolvedValue([{ ...completed, status: 'failed', error: 'The model call failed: 529', recommendations: [], proposedActions: [] }]);
    await renderPanel();

    expect(await screen.findByText('The analysis failed.')).toBeTruthy();
    expect(screen.getByText('The model call failed: 529')).toBeTruthy();
    expect(screen.queryByText('Nothing fits.')).toBeNull();
  });

  it('logs out on 401', async () => {
    mocked.listRuns.mockRejectedValue(new ApiError(401, 'Unauthorized'));
    const props = await renderPanel();
    await waitFor(() => expect(props.onUnauthorized).toHaveBeenCalled());
  });
});
