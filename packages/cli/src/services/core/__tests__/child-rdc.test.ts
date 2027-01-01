/** Every child rdc runs under the config of this run and shows the consent texts in its language. */
import { EventEmitter } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const spawned = vi.hoisted((): string[][] => []);
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  spawn: (_command: string, args: string[]) => {
    spawned.push(args);
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
    });
    queueMicrotask(() => child.emit('close', 0));
    return child;
  },
}));

import { setConfigNameOverride } from '../../config/config-name.js';
import { childMachineSteps } from '../../forensics/machine-steps.js';
import { liveServerDeps } from '../../server/deps.js';
import { childRdcGlobals } from '../child-rdc.js';
import { resetConsentLanguageForTests, setConsentLanguage } from '../context-language.js';

beforeEach(() => {
  vi.stubEnv('RDC_CONSENT_LANG', undefined);
  spawned.length = 0;
  setConfigNameOverride('work');
  setConsentLanguage('de');
});
afterEach(() => {
  setConfigNameOverride(null);
  resetConsentLanguageForTests();
  vi.unstubAllEnvs();
});

const GLOBALS = ['--config', 'work', '--lang', 'de'] as const;

it('names the config and the consent language', () => {
  expect(childRdcGlobals()).toEqual(GLOBALS);
  setConsentLanguage('en');
  expect(childRdcGlobals()).toEqual(['--config', 'work', '--lang', 'en']);
});

it('reaches the children of server install and of incident declare', async () => {
  await liveServerDeps().rdc(['machine', 'setup', 'm', '--yes']);
  await childMachineSteps.fork('shop', 'evidence');
  expect(spawned).toEqual([
    expect.arrayContaining([...GLOBALS, 'machine', 'setup', 'm', '--yes']),
    expect.arrayContaining([...GLOBALS, 'repo', 'fork', 'shop', '--tag', 'evidence']),
  ]);
  for (const args of spawned) {
    const at = args.indexOf('--config');
    expect(args.slice(at, at + 4)).toEqual(GLOBALS);
  }
});

it('every place that starts a child rdc reads the config anew when it has ended', () => {
  const src = path.resolve(import.meta.dirname, '../../..');
  const starters = readdirSync(src, { recursive: true, encoding: 'utf-8' })
    .filter((file) => file.endsWith('.ts') && !file.includes('__tests__'))
    .filter((file) => !file.endsWith('core/child-rdc.ts'))
    .map((file) => ({ file, code: readFileSync(path.join(src, file), 'utf-8') }))
    .filter(({ code }) => code.includes('childRdcGlobals()'));
  expect(starters.length).toBeGreaterThan(2);
  for (const { file, code } of starters) {
    expect(code, file).toMatch(/on\('close', \(code\) => \{\n\s+childRdcEnded\(\);/);
    // A further child process in one of these files is looked at here: one that is an rdc needs a handler of its own.
    expect(code, file).toMatch(/^import \{ spawn \} from 'node:child_process';$/m);
    expect(code.split('child_process'), file).toHaveLength(2);
    const spawns = code.split(/\bspawn\(/).length - 1;
    expect(spawns, file).toBe(file.endsWith('server/deps.ts') ? 2 : 1);
  }
});
