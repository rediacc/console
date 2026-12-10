import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Real inquirer, no mock: a prompt type the installed version dropped (as 'list' was in 14.0.0) only fails here.
const USED_TYPES = ['password', 'confirm', 'input', 'select'];
const WRAPPERS = ['prompt.ts', 'server-prompts.ts', 'region-prompt.ts'];

async function registeredTypes(): Promise<string[]> {
  const { createPromptModule } = await import('inquirer');
  return Object.keys(createPromptModule().prompts);
}

describe('inquirer prompt types used by the CLI wrappers', () => {
  it('registers every type the wrappers rely on', async () => {
    const registered = await registeredTypes();
    for (const type of USED_TYPES) expect(registered).toContain(type);
  });

  it('keeps every type literal in the wrapper sources registered', async () => {
    const registered = await registeredTypes();
    for (const file of WRAPPERS) {
      const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      for (const m of src.matchAll(/type:\s*'([a-z]+)'/g)) expect(registered).toContain(m[1]);
    }
  });
});
