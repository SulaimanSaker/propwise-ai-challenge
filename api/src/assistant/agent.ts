// The agent loop: ask the model, run the tools it calls, repeat until it submits its analysis.
// Every tool call goes in the trace. A model or tool failure ends the run as failed: it is never "nothing found".

import Anthropic from '@anthropic-ai/sdk';
import type { RunTraceEntry } from '../entities';
import { callCostUsd } from './cost';
import { ModelClient } from './model-client';
import { asData, buildUserMessage, LeadContext, SYSTEM_PROMPT } from './prompt';
import { SubmitAnalysisInput, submitAnalysisInput, TOOL_DEFINITIONS, TOOL_NAMES } from './schemas';
import { ToolInputError, ToolSet } from './tools';

/** Model calls per run. A normal run needs 2-4. */
export const MAX_TURNS = 8;
/** The run must answer within 2 minutes (TASK.md); stop well before that. */
export const RUN_DEADLINE_MS = 100_000;
const MAX_CALL_MS = 60_000;
const MIN_CALL_MS = 5_000;
const MAX_TOKENS = 8_000;
/** Invalid analyses the model may resubmit before the run fails. */
const MAX_SUBMIT_RETRIES = 2;

export interface RunUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface AgentResult {
  analysis: SubmitAnalysisInput;
  trace: RunTraceEntry[];
  usage: RunUsage;
}

/** The run failed. Carries the trace and usage so far, so the failed run still shows what happened. */
export class AgentError extends Error {
  constructor(
    message: string,
    readonly trace: RunTraceEntry[],
    readonly usage: RunUsage,
  ) {
    super(message);
  }
}

function errorText(error: unknown): string {
  if (error instanceof Anthropic.APIError) return `${error.status ?? 'no status'} ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

function zodMessage(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  return error.issues.map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`).join('; ');
}

export interface RunAgentOptions {
  client: ModelClient;
  tools: ToolSet;
  context: LeadContext;
  now?: () => number;
}

export async function runAgent({ client, tools, context, now = Date.now }: RunAgentOptions): Promise<AgentResult> {
  const deadline = now() + RUN_DEADLINE_MS;
  const trace: RunTraceEntry[] = [];
  const usage: RunUsage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const fail = (message: string): never => {
    throw new AgentError(message, trace, usage);
  };
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: buildUserMessage(context) }];
  let nudged = false;
  let badSubmits = 0;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const remaining = deadline - now();
    if (remaining < MIN_CALL_MS) fail('The assistant ran out of time before finishing.');

    let response: Anthropic.Message;
    try {
      response = await client.createMessage(
        {
          system: SYSTEM_PROMPT,
          tools: TOOL_DEFINITIONS,
          tool_choice: { type: 'auto' },
          max_tokens: MAX_TOKENS,
          messages,
        },
        { timeoutMs: Math.min(MAX_CALL_MS, remaining) },
      );
    } catch (error) {
      return fail(`The model call failed: ${errorText(error)}`);
    }

    usage.inputTokens += response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0) + (response.usage.cache_read_input_tokens ?? 0);
    usage.outputTokens += response.usage.output_tokens;
    usage.costUsd = Math.round((usage.costUsd + callCostUsd(client.model, response.usage)) * 1_000_000) / 1_000_000;

    if (response.stop_reason === 'refusal') fail('The model declined to analyse this message.');
    if (response.stop_reason === 'max_tokens') fail('The model’s answer was cut off (max_tokens).');

    // Thinking blocks included: they go back unchanged.
    messages.push({ role: 'assistant', content: response.content });
    const toolUses = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use');

    if (toolUses.length === 0) {
      if (nudged) fail('The model stopped without submitting an analysis.');
      nudged = true;
      messages.push({ role: 'user', content: 'Call submit_analysis now with your finished analysis.' });
      continue;
    }

    // Data tools first, in the order the model asked; the analysis last.
    const ordered = [...toolUses.filter((use) => use.name !== TOOL_NAMES.submit), ...toolUses.filter((use) => use.name === TOOL_NAMES.submit)];
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const use of ordered) {
      const started = now();
      if (use.name === TOOL_NAMES.submit) {
        const parsed = submitAnalysisInput.safeParse(use.input);
        if (parsed.success) {
          trace.push({ tool: use.name, input: use.input, output: { accepted: true }, durationMs: now() - started });
          return { analysis: parsed.data, trace, usage };
        }
        const message = `Invalid analysis: ${zodMessage(parsed.error)}`;
        trace.push({ tool: use.name, input: use.input, error: message, durationMs: now() - started });
        if (++badSubmits > MAX_SUBMIT_RETRIES) fail('The model kept submitting an invalid analysis.');
        results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: message });
        continue;
      }

      try {
        const output = await tools.execute(use.name, use.input);
        trace.push({ tool: use.name, input: use.input, output: output ?? null, durationMs: now() - started });
        results.push({ type: 'tool_result', tool_use_id: use.id, content: asData(output ?? null) });
      } catch (error) {
        trace.push({ tool: use.name, input: use.input, error: errorText(error), durationMs: now() - started });
        if (!(error instanceof ToolInputError)) fail(`The tool ${use.name} failed: ${errorText(error)}`);
        results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: errorText(error) });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  return fail(`The assistant did not finish within ${MAX_TURNS} steps.`);
}
