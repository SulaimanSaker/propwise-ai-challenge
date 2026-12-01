// Runs the AI assistant once on a seed lead against a running API, with the real model, and prints the result.
// A dev tool for live checks and the demo; it spends a little from the API key (about $0.002 per run on Haiku 5.5).
//
// Usage: node api/scripts/live-run.mjs <leadKey> [baseUrl]
//   e.g. node api/scripts/live-run.mjs karim                         (API on http://localhost:3001)
//        node api/scripts/live-run.mjs hala http://localhost:3011
// Lead keys are the "key" fields in seed/leads.json. The full run JSON is saved to the OS temp folder.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Same as stableId() in api/src/db/stable-id.ts (copied: this script runs without TypeScript). */
function stableId(kind, key) {
  const bytes = createHash('sha1').update(`propwise-challenge:${kind}:${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const [leadKey, base = 'http://localhost:3001'] = process.argv.slice(2);
if (!leadKey) {
  console.error('Usage: node api/scripts/live-run.mjs <leadKey> [baseUrl]');
  process.exit(1);
}
const login = await fetch(`${base}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'sara@marinabay.test', password: 'challenge123' }),
}).then((r) => r.json());
const headers = { Authorization: `Bearer ${login.accessToken}`, 'Content-Type': 'application/json' };
const leadId = stableId('lead', leadKey);
const lead = await fetch(`${base}/leads/${leadId}`, { headers }).then((r) => r.json());
const latest = lead.messages.filter((m) => m.direction === 'inbound').at(-1);

const started = Date.now();
const response = await fetch(`${base}/leads/${leadId}/assistant/runs`, { method: 'POST', headers, body: '{}' });
const run = await response.json();
const saved = join(tmpdir(), `propwise-run-${leadKey}.json`);
writeFileSync(saved, JSON.stringify(run, null, 2));
console.log(`(full run saved to ${saved})`);

console.log(`=== ${leadKey}: HTTP ${response.status} in ${((Date.now() - started) / 1000).toFixed(1)}s, status ${run.status}, cost $${run.costUsd}`);
console.log(`message (sent ${latest.sentAt}): ${latest.body}`);
if (run.error) console.log(`ERROR: ${run.error}`);
console.log(`requirements: ${JSON.stringify(run.requirements)}`);
for (const r of run.recommendations) console.log(`  REC ${r.reference} AED ${r.priceAed} yield ${r.grossYieldPct}% - ${r.reason}`);
if (run.recommendations.length === 0) console.log('  (no recommendations)');
console.log(`summary: ${run.summary}`);
for (const a of run.proposedActions) console.log(`  ACTION ${a.type}: "${a.task?.title}" due ${a.task?.dueAt} clarification=${a.needsClarification}`);
for (const t of run.trace) console.log(`  TRACE ${t.tool} ${JSON.stringify(t.input).slice(0, 150)} -> ${t.error ? 'ERROR ' + t.error : 'ok'} (${t.durationMs}ms)`);
