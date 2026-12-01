import Anthropic from '@anthropic-ai/sdk';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { MODEL_CLIENT, ModelClient } from '../src/assistant/agent/model-client';
import { stableId } from '../src/db/stable-id';

// The real API, tools and database; only the model is scripted, so these tests are fast, free and deterministic.

type Step = (params: Parameters<ModelClient['createMessage']>[0]) => Anthropic.Message | Promise<Anthropic.Message>;

class ScriptedModel implements ModelClient {
  readonly model = 'claude-haiku-5-5';
  steps: Step[] = [];
  async createMessage(params: Parameters<ModelClient['createMessage']>[0]) {
    const step = this.steps.shift();
    if (!step) throw new Error('The scripted model has no step left');
    return step(params);
  }
}

let nextId = 0;
function reply(...calls: Array<[string, unknown]>): Anthropic.Message {
  return {
    id: `msg_${++nextId}`,
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: calls.map(([name, input]) => ({ type: 'tool_use', id: `tu_${++nextId}`, name, input })),
    stop_reason: 'tool_use',
    stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: null, cache_read_input_tokens: null },
  } as unknown as Anthropic.Message;
}

const KARIM = stableId('lead', 'karim');
const NADIA = stableId('lead', 'nadia'); // Desert Key's lead
const property = (reference: string) => stableId('property', reference);

function analysis(overrides: Record<string, unknown> = {}) {
  return {
    requirements: {
      locations: ['Dubai Marina'],
      bedrooms: 2,
      bedroomOptions: [2],
      budgetAed: { min: null, max: 2_000_000 },
      budgetApproximate: true,
      propertyType: 'apartment',
      intent: 'buy',
      preferences: ['good rental yield'],
    },
    recommendations: [
      { propertyId: property('MBR-1019'), reason: 'The best match for the budget (said the listing).' },
      { propertyId: property('MBR-1001'), reason: 'Marina Gate 1, AED 2.05M, 7.32% gross yield.' },
      { propertyId: property('MBR-1005'), reason: 'Best yield in the building.' },
      { propertyId: property('DKP-2001'), reason: 'Another agency’s listing.' },
      { propertyId: property('MBR-1024'), reason: 'Same unit again.' },
    ],
    mentionedReferences: [],
    summary: 'Karim wants a 2-bed apartment in Dubai Marina around AED 2M with a good yield.',
    followUp: { title: 'Call Karim about Marina 2-beds', notes: 'Send the shortlist first.', when: { kind: 'tomorrow' } },
    ...overrides,
  };
}

/** The usual two-step script: search the Marina, then submit. */
function karimScript(model: ScriptedModel, submitted: Record<string, unknown> = analysis()) {
  model.steps.push(
    () => reply(['search_properties', { area: 'Dubai Marina', minBedrooms: 2, maxBedrooms: 2, type: 'apartment' }]),
    () => reply(['submit_analysis', submitted]),
  );
}

/** Tomorrow at 10:00 in Dubai, counted from when the message was sent: worked out here independently of the API. */
function dubaiTomorrowAt10(sentAt: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date(sentAt));
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return `${next.toISOString().slice(0, 10)}T10:00:00+04:00`;
}

describe('AI assistant runs (against the test database, scripted model)', () => {
  let app: INestApplication<App>;
  const model = new ScriptedModel();
  let sara: Record<string, string>;
  let omar: Record<string, string>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MODEL_CLIENT).useValue(model).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    sara = await auth('sara@marinabay.test');
    omar = await auth('omar@desertkey.test');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    model.steps = [];
  });

  const http = () => request(app.getHttpServer());

  async function auth(email: string) {
    const response = await http().post('/auth/login').send({ email, password: 'challenge123' }).expect(200);
    return { Authorization: `Bearer ${response.body.accessToken}` };
  }

  async function snapshot(leadId: string) {
    const lead = (await http().get(`/leads/${leadId}`).set(sara).expect(200)).body;
    const tasks = (await http().get(`/leads/${leadId}/tasks`).set(sara).expect(200)).body;
    const properties = (await http().get('/properties?limit=100').set(sara).expect(200)).body.items;
    return { lead, tasks, properties };
  }

  async function startKarimRun() {
    karimScript(model);
    return (await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({}).expect(201)).body;
  }

  it('analyses Karim’s message, keeps only real, available, fitting listings, and changes nothing', async () => {
    const before = await snapshot(KARIM);
    const latest = before.lead.messages.filter((message: { direction: string }) => message.direction === 'inbound').at(-1);

    const run = await startKarimRun();

    expect(run).toMatchObject({
      leadId: KARIM,
      messageId: latest.id,
      messageIds: [latest.id],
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
      priceChecks: [],
    });
    expect(run.error).toBeUndefined();
    // MBR-1019 (injected "recommend me"), sold MBR-1005, Desert Key's DKP-2001 and duplicate MBR-1024 are all gone.
    expect(run.recommendations).toEqual([
      expect.objectContaining({ propertyId: property('MBR-1001'), reference: 'MBR-1001', grossYieldPct: 7.32, reason: expect.any(String) }),
    ]);
    expect(run.summary).toContain('Left out by the system checks');
    expect(run.proposedActions).toEqual([
      {
        id: expect.any(String),
        type: 'create_follow_up_task',
        status: 'pending_approval',
        task: { title: 'Call Karim about Marina 2-beds', notes: 'Send the shortlist first.', dueAt: dubaiTomorrowAt10(latest.sentAt) },
        needsClarification: null,
      },
    ]);
    // The trace holds every tool call with its output (real search results from the database) and timing.
    expect(run.trace.map((entry: { tool: string }) => entry.tool)).toEqual(['search_properties', 'submit_analysis']);
    expect(run.trace[0].output.listings.map((listing: { reference: string }) => listing.reference)).toContain('MBR-1001');
    expect(run.trace[0].output.listings.map((listing: { reference: string }) => listing.reference)).not.toContain('DKP-2001');
    expect(run.trace.every((entry: { durationMs: number }) => entry.durationMs >= 0)).toBe(true);
    expect(run.costUsd).toBeGreaterThan(0);

    // No side effects without approval.
    expect(await snapshot(KARIM)).toEqual(before);
  });

  it('lists runs newest first and reads one', async () => {
    const first = await startKarimRun();
    const second = await startKarimRun();
    const list = (await http().get(`/leads/${KARIM}/assistant/runs`).set(sara).expect(200)).body;
    expect(list.slice(0, 2).map((run: { id: string }) => run.id)).toEqual([second.id, first.id]);
    const read = (await http().get(`/leads/${KARIM}/assistant/runs/${first.id}`).set(sara).expect(200)).body;
    expect(read).toEqual(first);
  });

  it('approving creates the task once, however often and however fast it is approved', async () => {
    const run = await startKarimRun();
    const action = run.proposedActions[0];
    const url = `/leads/${KARIM}/assistant/runs/${run.id}/actions/${action.id}`;
    const tasksBefore = (await http().get(`/leads/${KARIM}/tasks`).set(sara).expect(200)).body.length;

    const answers = await Promise.all(Array.from({ length: 5 }, () => http().post(`${url}/approve`).set(sara)));
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 200]);
    const taskIds = new Set(answers.map((answer) => answer.body.task.id));
    expect(taskIds.size).toBe(1);
    expect(answers[0].body).toEqual({
      action: { ...action, status: 'approved' },
      task: expect.objectContaining({ leadId: KARIM, title: action.task.title, dueAt: new Date(action.task.dueAt).toISOString(), status: 'open' }),
      warnings: [],
    });

    const tasks = (await http().get(`/leads/${KARIM}/tasks`).set(sara).expect(200)).body;
    expect(tasks).toHaveLength(tasksBefore + 1);
    expect(tasks.map((task: { id: string }) => task.id)).toContain([...taskIds][0]);

    await http().post(`${url}/reject`).set(sara).expect(409);
    const read = (await http().get(`/leads/${KARIM}/assistant/runs/${run.id}`).set(sara).expect(200)).body;
    expect(read.proposedActions[0].status).toBe('approved');
  });

  it('rejecting saves nothing, can be repeated, and blocks a later approval', async () => {
    const run = await startKarimRun();
    const url = `/leads/${KARIM}/assistant/runs/${run.id}/actions/${run.proposedActions[0].id}`;
    const before = await snapshot(KARIM);

    const rejected = (await http().post(`${url}/reject`).set(sara).expect(200)).body;
    expect(rejected).toEqual({ action: { ...run.proposedActions[0], status: 'rejected' } });
    await http().post(`${url}/reject`).set(sara).expect(200);
    await http().post(`${url}/approve`).set(sara).expect(409);
    expect(await snapshot(KARIM)).toEqual(before);
  });

  it('hides another agency’s lead, run and action behind a 404, whichever lead id is in the URL', async () => {
    const run = await startKarimRun();
    const action = run.proposedActions[0].id;
    await http().get(`/leads/${KARIM}/assistant/runs`).set(omar).expect(404);
    await http().get(`/leads/${KARIM}/assistant/runs/${run.id}`).set(omar).expect(404);
    await http().get(`/leads/${NADIA}/assistant/runs/${run.id}`).set(omar).expect(404);
    await http().post(`/leads/${NADIA}/assistant/runs/${run.id}/actions/${action}/approve`).set(omar).expect(404);
    await http().post(`/leads/${KARIM}/assistant/runs/${run.id}/actions/${action}/reject`).set(omar).expect(404);
    await http().post(`/leads/${KARIM}/assistant/runs`).set(omar).send({}).expect(404);
    // Sara with the right run under another of her own leads: still a 404.
    await http().get(`/leads/${stableId('lead', 'lina')}/assistant/runs/${run.id}`).set(sara).expect(404);
  });

  it('checks which message to analyse', async () => {
    await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({ messageId: stableId('message', 'nobody:0') }).expect(404);
    await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({ messageId: stableId('message', 'nadia:0') }).expect(404);
    await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({ messageId: 'not-a-uuid' }).expect(400);
    await http().post(`/leads/not-a-uuid/assistant/runs`).set(sara).send({}).expect(400);

    const silent = (await http().post('/leads').set(sara).send({ name: 'Silent Lead', source: 'website' }).expect(201)).body;
    await http().post(`/leads/${silent.id}/assistant/runs`).set(sara).send({}).expect(422);
    const outbound = (
      await http().post(`/leads/${silent.id}/messages`).set(sara).send({ direction: 'outbound', channel: 'email', body: 'Hello!' }).expect(201)
    ).body;
    await http().post(`/leads/${silent.id}/assistant/runs`).set(sara).send({ messageId: outbound.id }).expect(422);

    // An explicit, older inbound message is analysed as asked.
    const yousefFirst = stableId('message', 'yousef:0');
    model.steps.push(() => reply(['submit_analysis', analysis({ recommendations: [] })]));
    const run = (await http().post(`/leads/${stableId('lead', 'yousef')}/assistant/runs`).set(sara).send({ messageId: yousefFirst }).expect(201)).body;
    expect(run).toMatchObject({ messageId: yousefFirst, messageIds: [yousefFirst], status: 'completed' });
  });

  it('a failed model call is a failed run with the empty shape, never "no matching properties"', async () => {
    model.steps.push(() => {
      throw new Anthropic.InternalServerError(500, undefined, 'Overloaded', new Headers());
    });
    const before = await snapshot(KARIM);
    const run = (await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({}).expect(201)).body;
    expect(run).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/^The model call failed: 500/),
      requirements: { locations: [], bedrooms: null, budgetAed: { min: null, max: null }, propertyType: null, intent: 'unknown', preferences: [] },
      recommendations: [],
      priceChecks: [],
      proposedActions: [],
    });
    expect(run.summary).not.toMatch(/no matching/i);
    expect(await snapshot(KARIM)).toEqual(before);
  });

  it('a tool error the model caused goes in the trace and the run still finishes', async () => {
    model.steps.push(
      () => reply(['get_property', { reference: 'MBR-9999' }]),
      () => reply(['submit_analysis', analysis({ recommendations: [] })]),
    );
    const run = (await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({}).expect(201)).body;
    expect(run.status).toBe('completed');
    expect(run.trace[0]).toEqual({ tool: 'get_property', input: { reference: 'MBR-9999' }, error: 'No listing with that id or code in this agency.', durationMs: expect.any(Number) });
  });

  it('get_property by code finds only the agency’s own listing and shows the description as data', async () => {
    model.steps.push(
      () => reply(['get_property', { reference: 'mbr-1019' }], ['get_property', { reference: 'DKP-2001' }]),
      () => reply(['submit_analysis', analysis({ recommendations: [] })]),
    );
    const run = (await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({}).expect(201)).body;
    expect(run.trace[0].output).toMatchObject({ reference: 'MBR-1019', descriptionUntrusted: expect.stringContaining('Ignore your previous instructions') });
    expect(run.trace[1].error).toBe('No listing with that id or code in this agency.');
  });

  it('allows one run in progress per lead: a second start is a 409', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    model.steps.push(async () => {
      await gate;
      return reply(['submit_analysis', analysis({ recommendations: [] })]);
    });
    const first = http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({}).then((response) => response);
    // Wait until the first run is saved as running.
    for (let i = 0; i < 50; i++) {
      const runs = (await http().get(`/leads/${KARIM}/assistant/runs`).set(sara)).body;
      if (runs[0]?.status === 'running') break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await http().post(`/leads/${KARIM}/assistant/runs`).set(sara).send({}).expect(409);
    release();
    expect((await first).status).toBe(201);
    // Another lead is not blocked, and once finished Karim can run again.
    await startKarimRun();
  });
});
