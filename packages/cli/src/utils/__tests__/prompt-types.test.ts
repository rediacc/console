import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Real inquirer, no mock: a prompt type the installed version dropped (as 'list' was in 14.0.0) only fails here.
const USED_TYPES = ['password', 'confirm', 'input', 'select'] as const;
const SRC_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WRAPPER_IMPORT = /['"]inquirer['"]|from\s+['"][^'"]*\/(?:prompt|seen-question)(?:\.js)?['"]/;
const TYPE_LITERAL = /\btype:\s*(['"`])([A-Za-z0-9_-]+)\1/g;

function listSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory())
      return e.name === '__tests__' || e.name === 'node_modules' ? [] : listSources(p);
    return e.name.endsWith('.ts') ? [p] : [];
  });
}

/** Every source file under `root` that imports inquirer or a prompt helper. */
function discoverWrappers(root: string): string[] {
  return listSources(root).filter((f) => WRAPPER_IMPORT.test(readFileSync(f, 'utf8')));
}

/** Every `type: <literal>` in the wrapper sources (any quote style, any identifier characters). */
function typeLiterals(root: string): { file: string; type: string }[] {
  return discoverWrappers(root).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(TYPE_LITERAL)].map((m) => ({ file, type: m[2] }))
  );
}

async function registeredTypes(): Promise<string[]> {
  const { createPromptModule } = await import('inquirer');
  return Object.keys(createPromptModule().prompts);
}

describe('inquirer prompt types used by the CLI wrappers', () => {
  it('registers every type the wrappers rely on', async () => {
    const registered = await registeredTypes();
    for (const type of USED_TYPES) expect(registered).toContain(type);
  });

  it('discovers the known wrappers', () => {
    const names = discoverWrappers(SRC_ROOT).map((f) => f.slice(SRC_ROOT.length));
    for (const f of ['utils/prompt.ts', 'utils/server-prompts.ts', 'utils/region-prompt.ts'])
      expect(names).toContain(f);
  });

  it('keeps every type literal in the wrapper sources registered', async () => {
    const registered = await registeredTypes();
    const found = typeLiterals(SRC_ROOT);
    expect(found.length).toBeGreaterThan(0);
    for (const { file, type } of found)
      expect(registered, `${file}: type '${type}'`).toContain(type);
  });

  it('scans a new wrapper and every quote style in a fixture tree', async () => {
    const registered = await registeredTypes();
    const dir = mkdtempSync(join(tmpdir(), 'prompt-types-'));
    try {
      mkdirSync(join(dir, 'deep'));
      writeFileSync(
        join(dir, 'deep', 'new-wrapper.ts'),
        'import inquirer from "inquirer";\nask({ type: "zz-unregistered" });\nask({ type: `rawlist` });\nask({ type: \'input\' });\n'
      );
      writeFileSync(join(dir, 'unrelated.ts'), "const x = { type: 'nope' };\n");
      const found = typeLiterals(dir).map((t) => t.type);
      expect(found).toEqual(['zz-unregistered', 'rawlist', 'input']);
      expect(found.filter((t) => !registered.includes(t))).toEqual(
        expect.arrayContaining(['zz-unregistered'])
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
