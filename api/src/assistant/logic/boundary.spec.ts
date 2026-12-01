import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// logic/ holds the pure functions CLAUDE.md asks for: no Nest, no ORM, no Claude API, no I/O.
// A file here may import other logic/ files, and types from anywhere. Nothing else.
describe('the logic/ boundary', () => {
  const files = readdirSync(__dirname).filter((name) => name.endsWith('.ts') && !name.endsWith('.spec.ts'));

  it('has files to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)('%s imports only other logic/ files at runtime', (name) => {
    const source = readFileSync(join(__dirname, name), 'utf8');
    const runtimeImports = [...source.matchAll(/^\s*import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((match) => match[1]);
    const requires = [...source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)].map((match) => match[1]);
    const outside = [...runtimeImports, ...requires].filter((path) => !/^\.\/[^/]+$/.test(path));
    expect(outside).toEqual([]);
  });
});
