// PreToolUse guard. Exit code 2 blocks the tool call and shows stderr to Claude.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const input = JSON.parse(readFileSync(0, 'utf8'));
const { tool_name, tool_input = {} } = input;
const block = (msg) => {
  console.error(`guard: ${msg}`);
  process.exit(2);
};

if (tool_name === 'Edit' || tool_name === 'Write') {
  const p = (tool_input.file_path || '').replace(/\\/g, '/');
  if (/(^|\/)\.env(\.|$)/.test(p) && !p.endsWith('.env.example')) block('do not edit .env files');
  if (/api\/src\/migrations\/Migration\d+\.ts$/.test(p) && tool_name === 'Edit') {
    block('existing migrations are immutable; create a new one with db:migration:create');
  }
}

if (tool_name === 'Bash' && /\bgit\s+commit\b/.test(tool_input.command || '')) {
  if (/--no-verify/.test(tool_input.command)) block('--no-verify is not allowed');
  try {
    execSync('pnpm -C api typecheck && pnpm -C api test', { stdio: 'pipe' });
  } catch (e) {
    block('api typecheck/unit tests failing:\n' + String(e.stdout || e.message).slice(-1500));
  }
}
