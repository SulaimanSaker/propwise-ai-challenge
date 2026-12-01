import Anthropic from '@anthropic-ai/sdk';
import { AgentError, MAX_TURNS, runAgent } from './agent';
import { ModelClient } from './model-client';
import { LeadContext } from './prompt';
import { SubmitAnalysisInput } from './schemas';
import { ToolInputError, ToolSet } from './tools';

const PROPERTY_ID = '473a131f-4f8c-52d5-88d5-88ac173f49ea';

const CONTEXT: LeadContext = {
  leadName: 'Karim Mansour',
  messages: [{ id: 'm1', direction: 'inbound', sentAt: new Date('2026-10-16T08:00:00Z'), body: 'A 2-bed in Dubai Marina, around 2M. Follow up tomorrow?' }],
  newMessageIds: ['m1'],
  timeZone: 'Asia/Dubai',
  knownAreas: ['Dubai Marina'],
};

const ANALYSIS: SubmitAnalysisInput = {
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
  recommendations: [{ propertyId: PROPERTY_ID, reason: 'Fits, 7.32% gross yield.' }],
  mentionedReferences: [],
  summary: 'Karim wants a 2-bed in Dubai Marina around AED 2M.',
  followUp: { title: 'Call Karim', notes: null, when: { kind: 'tomorrow' } },
};

let nextId = 0;
function toolCall(name: string, input: unknown): Anthropic.ToolUseBlock {
  return { type: 'tool_use', id: `tu_${++nextId}`, name, input } as Anthropic.ToolUseBlock;
}

function reply(content: Anthropic.ContentBlock[], stop: Anthropic.Message['stop_reason'] = 'tool_use'): Anthropic.Message {
  return {
    id: `msg_${++nextId}`,
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: null, cache_read_input_tokens: null },
  } as unknown as Anthropic.Message;
}

/** A model that answers from a script, and remembers what it was sent. */
function scriptedModel(...steps: Array<Anthropic.Message | Error>) {
  const requests: Array<Parameters<ModelClient['createMessage']>[0]> = [];
  const client: ModelClient = {
    model: 'claude-haiku-5-5',
    createMessage: async (params) => {
      requests.push(structuredClone(params));
      const step = steps.shift();
      if (!step) throw new Error('script ran out');
      if (step instanceof Error) throw step;
      return step;
    },
  };
  return { client, requests };
}

function fakeTools(handler: (name: string, input: unknown) => unknown): ToolSet & { calls: Array<[string, unknown]> } {
  const calls: Array<[string, unknown]> = [];
  return {
    calls,
    execute: async (name, input) => {
      calls.push([name, input]);
      return handler(name, input);
    },
  };
}

const SEARCH_RESULT = { total: 1, returned: 1, listings: [{ propertyId: PROPERTY_ID, reference: 'MBR-1001' }] };

describe('runAgent', () => {
  it('searches, then returns the submitted analysis with a full trace and the usage', async () => {
    const { client, requests } = scriptedModel(
      reply([toolCall('search_properties', { area: 'Dubai Marina', minBedrooms: 2, maxBedrooms: 2 })]),
      reply([toolCall('submit_analysis', ANALYSIS)]),
    );
    const tools = fakeTools(() => SEARCH_RESULT);

    const result = await runAgent({ client, tools, context: CONTEXT });

    expect(result.analysis).toEqual(ANALYSIS);
    expect(tools.calls).toEqual([['search_properties', { area: 'Dubai Marina', minBedrooms: 2, maxBedrooms: 2 }]]);
    expect(result.trace.map(({ tool, output, error }) => ({ tool, output, error }))).toEqual([
      { tool: 'search_properties', output: SEARCH_RESULT, error: undefined },
      { tool: 'submit_analysis', output: { accepted: true }, error: undefined },
    ]);
    expect(result.trace.every((entry) => typeof entry.durationMs === 'number')).toBe(true);
    expect(result.usage).toEqual({ inputTokens: 2000, outputTokens: 400, costUsd: 0.0004 });
    // The second request carried the tool result back.
    const lastTurn = requests[1].messages.at(-1)!;
    expect(lastTurn.role).toBe('user');
    expect(JSON.stringify(lastTurn.content)).toContain('MBR-1001');
  });

  it('fails the run when a tool breaks, never reporting "nothing found"', async () => {
    const { client } = scriptedModel(reply([toolCall('search_properties', {})]), reply([toolCall('submit_analysis', { ...ANALYSIS, recommendations: [] })]));
    const tools = fakeTools(() => {
      throw new Error('connection terminated');
    });

    const error = await runAgent({ client, tools, context: CONTEXT }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AgentError);
    expect((error as AgentError).message).toBe('The tool search_properties failed: connection terminated');
    expect((error as AgentError).trace).toEqual([
      { tool: 'search_properties', input: {}, error: 'connection terminated', durationMs: expect.any(Number) },
    ]);
  });

  it('hands the model its own mistakes (bad input, unknown listing) and carries on', async () => {
    const { client, requests } = scriptedModel(
      reply([toolCall('get_property', { reference: 'MBR-9999' })]),
      reply([toolCall('submit_analysis', ANALYSIS)]),
    );
    const tools = fakeTools(() => {
      throw new ToolInputError('No listing with that id or code in this agency.');
    });

    const result = await runAgent({ client, tools, context: CONTEXT });

    expect(result.trace[0]).toEqual({
      tool: 'get_property',
      input: { reference: 'MBR-9999' },
      error: 'No listing with that id or code in this agency.',
      durationMs: expect.any(Number),
    });
    const sent = requests[1].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    expect(sent[0]).toMatchObject({ type: 'tool_result', is_error: true });
  });

  it('fails the run when the model call fails', async () => {
    const { client } = scriptedModel(new Error('overloaded'));
    await expect(runAgent({ client, tools: fakeTools(() => null), context: CONTEXT })).rejects.toThrow('The model call failed: overloaded');
  });

  it('sends an invalid analysis back with the reasons, then accepts the corrected one', async () => {
    const invalid = { ...ANALYSIS, recommendations: [{ propertyId: 'MBR-1001', reason: 'x' }] };
    const { client, requests } = scriptedModel(reply([toolCall('submit_analysis', invalid)]), reply([toolCall('submit_analysis', ANALYSIS)]));

    const result = await runAgent({ client, tools: fakeTools(() => null), context: CONTEXT });

    expect(result.analysis).toEqual(ANALYSIS);
    expect(result.trace[0].error).toMatch(/^Invalid analysis: recommendations\.0\.propertyId/);
    expect(JSON.stringify(requests[1].messages.at(-1)!.content)).toContain('is_error');
  });

  it('gives up after repeated invalid analyses', async () => {
    const invalid = reply([toolCall('submit_analysis', { summary: 'no' })]);
    const { client } = scriptedModel(invalid, reply([toolCall('submit_analysis', {})]), reply([toolCall('submit_analysis', {})]));
    await expect(runAgent({ client, tools: fakeTools(() => null), context: CONTEXT })).rejects.toThrow('kept submitting an invalid analysis');
  });

  it('asks once for the analysis when the model answers in text, then fails if it still does not submit', async () => {
    const text = { type: 'text', text: 'Here are some options…' } as Anthropic.TextBlock;
    const ok = scriptedModel(reply([text], 'end_turn'), reply([toolCall('submit_analysis', ANALYSIS)]));
    await expect(runAgent({ client: ok.client, tools: fakeTools(() => null), context: CONTEXT })).resolves.toMatchObject({ analysis: ANALYSIS });
    expect(ok.requests[1].messages.at(-1)).toEqual({ role: 'user', content: 'Call submit_analysis now with your finished analysis.' });

    const stubborn = scriptedModel(reply([text], 'end_turn'), reply([text], 'end_turn'));
    await expect(runAgent({ client: stubborn.client, tools: fakeTools(() => null), context: CONTEXT })).rejects.toThrow(
      'stopped without submitting an analysis',
    );
  });

  it('fails on a refusal or a cut-off answer', async () => {
    const refusal = scriptedModel(reply([], 'refusal'));
    await expect(runAgent({ client: refusal.client, tools: fakeTools(() => null), context: CONTEXT })).rejects.toThrow('declined');
    const cut = scriptedModel(reply([], 'max_tokens'));
    await expect(runAgent({ client: cut.client, tools: fakeTools(() => null), context: CONTEXT })).rejects.toThrow('cut off');
  });

  it('stops after the step limit and when time runs out', async () => {
    const looping = scriptedModel(...Array.from({ length: MAX_TURNS }, () => reply([toolCall('search_properties', {})])));
    await expect(runAgent({ client: looping.client, tools: fakeTools(() => SEARCH_RESULT), context: CONTEXT })).rejects.toThrow(
      `did not finish within ${MAX_TURNS} steps`,
    );

    let clock = 0;
    const slow = scriptedModel(reply([toolCall('search_properties', {})]));
    const tools = fakeTools(() => {
      clock += 99_000;
      return SEARCH_RESULT;
    });
    await expect(runAgent({ client: slow.client, tools, context: CONTEXT, now: () => clock })).rejects.toThrow('ran out of time');
  });

  it('runs the data tools before taking an analysis sent in the same turn', async () => {
    const { client } = scriptedModel(reply([toolCall('submit_analysis', ANALYSIS), toolCall('search_properties', {})]));
    const tools = fakeTools(() => SEARCH_RESULT);
    const result = await runAgent({ client, tools, context: CONTEXT });
    expect(result.trace.map((entry) => entry.tool)).toEqual(['search_properties', 'submit_analysis']);
  });
});
