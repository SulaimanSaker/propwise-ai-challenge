// Eval harness: boots the real API in-process (real model, real tools, the freshly reset test database), records
// every fact a case checks and the trace of every run it makes, and writes the pass/fail report.
//
// Runs under Jest (ts-jest) on purpose: tsx compiles with esbuild, which emits no decorator metadata, so Nest cannot
// inject the services (`Nest can't resolve dependencies of the RunsService`).

import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import type { AssistantRunDto } from '../src/common/dto';
import { stableId } from '../src/db/stable-id';

export const leadId = (key: string) => stableId('lead', key);
export const propertyId = (reference: string) => stableId('property', reference);

export interface EvalApi {
  app: INestApplication<App>;
  http: () => ReturnType<typeof request>;
  /** Sara's Authorization header (Marina Bay Realty). */
  sara: Record<string, string>;
}

/** Boots AppModule as the e2e tests do. `customise` can override a provider (the tool-failure case). */
export async function bootApi(customise: (builder: TestingModuleBuilder) => TestingModuleBuilder = (builder) => builder): Promise<EvalApi> {
  const moduleRef = await customise(Test.createTestingModule({ imports: [AppModule] })).compile();
  const app = moduleRef.createNestApplication({ logger: ['error', 'warn'] });
  await app.listen(0, '127.0.0.1');
  const http = () => request(app.getHttpServer());
  const login = await http().post('/auth/login').send({ email: 'sara@marinabay.test', password: 'challenge123' }).expect(200);
  return { app, http, sara: { Authorization: `Bearer ${login.body.accessToken}` } };
}

/** Starts a run with the button endpoint and returns the finished run. */
export async function startRun(api: EvalApi, lead: string, body: { messageId?: string } = {}): Promise<AssistantRunDto> {
  const response = await api.http().post(`/leads/${leadId(lead)}/assistant/runs`).set(api.sara).send(body);
  if (response.status !== 201) throw new Error(`POST run for ${lead}: HTTP ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
}

export interface Check {
  fact: string;
  pass: boolean;
  detail?: string;
}

export interface CaseResult {
  name: string;
  covers: string;
  verdict: 'PASS' | 'FAIL';
  checks: Check[];
  crash?: string;
  durationMs: number;
  runs: Array<{ lead: string; run: AssistantRunDto }>;
}

export class CaseRecorder {
  readonly checks: Check[] = [];
  readonly runs: CaseResult['runs'] = [];

  /** Records one fact. Never throws, so a case reports every fact, not only the first that fails. */
  check(fact: string, pass: boolean, detail?: unknown): boolean {
    this.checks.push({ fact, pass, ...(detail === undefined ? {} : { detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }) });
    return pass;
  }

  /** Attaches a run to this case, so its trace is saved in the report. */
  usesRun(lead: string, run: AssistantRunDto): AssistantRunDto {
    this.runs.push({ lead, run });
    return run;
  }
}

/** Runs one case body, records its result, and gives the Jest verdict. */
export async function runCase(results: CaseResult[], name: string, covers: string, body: (c: CaseRecorder) => Promise<void>): Promise<void> {
  const recorder = new CaseRecorder();
  const started = Date.now();
  let crash: string | undefined;
  try {
    await body(recorder);
  } catch (error) {
    crash = error instanceof Error ? (error.stack ?? error.message) : String(error);
  }
  const failed = recorder.checks.filter((check) => !check.pass);
  const verdict = crash || failed.length > 0 || recorder.checks.length === 0 ? 'FAIL' : 'PASS';
  results.push({ name, covers, verdict, checks: recorder.checks, crash, durationMs: Date.now() - started, runs: recorder.runs });
  if (crash) throw new Error(`${name} crashed: ${crash}`);
  expect(failed).toEqual([]);
  expect(recorder.checks.length).toBeGreaterThan(0);
}

/** Total model cost of the runs in the results, counting a run shared by several cases once. */
function totalCost(results: CaseResult[]): number {
  const byRun = new Map<string, number>();
  for (const result of results) for (const { run } of result.runs) byRun.set(run.id, run.costUsd);
  return [...byRun.values()].reduce((sum, cost) => sum + cost, 0);
}

function traceLine(entry: AssistantRunDto['trace'][number]): string {
  const outcome = entry.error ? `ERROR: ${entry.error}` : 'ok';
  const input = JSON.stringify(entry.input);
  const shown = input.length > 300 ? `${input.slice(0, 300)}... (full input in report.json)` : input;
  return `\`${entry.tool}\` ${shown} -> ${outcome} (${entry.durationMs} ms)`;
}

/** Prints the pass/fail table and writes evals/report.md (readable) and evals/report.json (full runs and traces). */
export function writeReport(results: CaseResult[], model: string): void {
  const passed = results.filter((result) => result.verdict === 'PASS').length;
  const cost = totalCost(results);
  const width = Math.max(...results.map((result) => result.name.length));

  const table = [
    '',
    `Eval report (${model}): ${passed}/${results.length} passed, model cost $${cost.toFixed(4)}`,
    ...results.map((result) => {
      const failed = result.checks.filter((check) => !check.pass);
      const why = result.crash ? `  crashed: ${result.crash.split('\n')[0]}` : failed.map((check) => `\n      x ${check.fact}${check.detail ? ` (${check.detail})` : ''}`).join('');
      return `  ${result.verdict}  ${result.name.padEnd(width)}  ${result.checks.filter((check) => check.pass).length}/${result.checks.length} facts  [${result.covers}]${why}`;
    }),
    '',
  ].join('\n');
  process.stdout.write(table);

  const md: string[] = [
    '# Eval report',
    '',
    `Generated by \`pnpm -C api eval\` on ${new Date().toISOString()} against a freshly seeded test database.`,
    `Model: \`${model}\`. **${passed}/${results.length} cases passed.** Model cost of this run: $${cost.toFixed(4)}.`,
    'Full runs (requirements, recommendations, actions, complete tool inputs and outputs) are in `report.json`.',
    '',
    '| Case | Covers | Verdict | Facts |',
    '| --- | --- | --- | --- |',
    ...results.map((result) => `| \`${result.name}\` | ${result.covers} | ${result.verdict} | ${result.checks.filter((check) => check.pass).length}/${result.checks.length} |`),
    '',
  ];
  const shownIn = new Map<string, string>();
  for (const result of results) {
    md.push(`## ${result.name}: ${result.verdict}`, '', `Covers: ${result.covers}. Took ${(result.durationMs / 1000).toFixed(1)} s.`, '');
    if (result.crash) md.push('```', result.crash, '```', '');
    for (const check of result.checks) md.push(`- ${check.pass ? 'PASS' : '**FAIL**'} ${check.fact}${check.detail ? `: \`${check.detail}\`` : ''}`);
    for (const { lead, run } of result.runs) {
      if (shownIn.has(run.id)) {
        md.push('', `Uses the same run for **${lead}** as \`${shownIn.get(run.id)}\` (trace there).`);
        continue;
      }
      shownIn.set(run.id, result.name);
      md.push('', `Run for **${lead}**: status \`${run.status}\`${run.error ? `, error "${run.error}"` : ''}, cost $${run.costUsd.toFixed(4)}.`);
      md.push(`Recommended: ${run.recommendations.map((item) => item.reference).join(', ') || '(none)'}.`);
      md.push('Trace:', ...(run.trace.length ? run.trace.map((entry) => `1. ${traceLine(entry)}`) : ['(no tool calls)']));
    }
    md.push('');
  }
  writeFileSync(join(__dirname, 'report.md'), md.join('\n'));
  writeFileSync(join(__dirname, 'report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), model, passed, total: results.length, costUsd: cost, cases: results }, null, 2));
}
