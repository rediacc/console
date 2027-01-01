/** The text of a failure for an AI in a terminal has no value of its config in it. A person reads it as it came. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const reader = vi.hoisted(() => ({ isAi: true }));
vi.mock('../agent-environment.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => reader.isAi,
}));

const { maskValuesOf } = await import('../../services/redact/shortened.js');
const { outputService } = await import('../../services/core/output.js');
const { setCurrentOutputFormat } = await import('../../services/core/output-format.js');
const { routeLogEvent } = await import('../../services/executor/daemon/client.js');
const { parseJobHandle, parseJobList } = await import('../../services/executor/job-client.js');
const { renderJobEvent } = await import('../../services/executor/job-remote.js');
const { echoRenetFailure, surfaceRenetWarnings } = await import(
  '../../services/executor/renet-output.js'
);
const { createQuietStderrPump } = await import('../../services/executor/stderr-pump.js');
const { CliExitError } = await import('../cli-exit-error.js');
const { showError } = await import('../errors.js');
const { renderLocalExecutionFailure } = await import('../local-execution-failures.js');

const VALUE = 'seven quiet boats under the harbour lantern';
const CONFIG = {
  schemaVersion: 3,
  id: 'cfg-t',
  version: 1,
  resources: {
    repositories: { shop: { tags: { latest: { secrets: { MOTTO: { value: VALUE } } } } } },
  },
} as unknown as RdcConfig;

const WORDS = `the motto ${VALUE} was refused`;
const ofTheApp = `PASSWORD=${'lantern'.repeat(3)}`;
let said = '';

beforeEach(() => {
  said = '';
  const keep = (chunk: unknown) => {
    said += String(chunk);
    return true;
  };
  vi.spyOn(process.stderr, 'write').mockImplementation(keep);
  vi.spyOn(process.stdout, 'write').mockImplementation(keep);
  vi.spyOn(console, 'error').mockImplementation((...all) => keep(all.join(' ')));
  vi.spyOn(console, 'warn').mockImplementation((...all) => keep(all.join(' ')));
  vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  maskValuesOf(CONFIG);
  outputService.getWarnings().length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  maskValuesOf(null);
  setCurrentOutputFormat('table');
  reader.isAi = true;
  process.exitCode = undefined;
});

const pump = (chunks: readonly string[], failed: boolean) => {
  const one = createQuietStderrPump();
  for (const chunk of chunks) one.write(chunk);
  one.flush(failed);
};
const asJson = (run: () => void) => () => {
  setCurrentOutputFormat('json');
  run();
};
const failure = { error: WORDS, stderr: `first\n${WORDS}`, errorGuidance: WORDS, exitCode: 1 };
const thrown = () => new CliExitError('GENERAL_ERROR', WORDS, { details: [WORDS, 'more'] });

const PLACES: [string, () => void][] = [
  ['a failure', () => renderLocalExecutionFailure(failure, 'it failed')],
  ['a failure as JSON', asJson(() => renderLocalExecutionFailure(failure, 'it failed'))],
  ['the whole output of a failure', () => void echoRenetFailure(1, WORDS, {} as never)],
  ['a warning', () => surfaceRenetWarnings(0, `level=warning msg="${WORDS}"`, {} as never)],
  ['a line while it runs', () => pump([`${WORDS}\n`], false)],
  ['a line in two pieces', () => pump([WORDS.slice(0, 20), `${WORDS.slice(20)}\n`], false)],
  ['a last line without an end', () => pump([WORDS], true)],
  ['a line kept until the failure', () => pump([`time="1" level=info msg="${WORDS}"\n`], true)],
  [
    'a line through the background process',
    () => routeLogEvent({ type: 'log', level: 'error', msg: WORDS }, () => undefined, false),
  ],
  ['a line of a job', () => renderJobEvent({ type: 'log', level: 'error', msg: WORDS })],
  ['an error that a command threw', () => showError(thrown())],
  ['such an error as JSON', asJson(() => showError(thrown()))],
];

describe.each(PLACES)('%s', (_, show) => {
  it('has no value of the config for an AI, and says the rest', () => {
    show();
    const shown = said.replaceAll(/\s+/g, ' ');
    expect(shown).toContain('was refused');
    expect(shown).not.toContain('quiet boats');
  });

  it('control: a person reads it as it came', () => {
    reader.isAi = false;
    show();
    expect(said.replaceAll(/\s+/g, ' ')).toContain('quiet boats');
  });
});

describe('what a name or a shape shows to be a secret', () => {
  it('is masked in the words of a machine', () => {
    echoRenetFailure(1, `refused: ${ofTheApp}`, {} as never);
    expect(said).toContain('refused');
    expect(said).not.toContain('lanternlantern');
  });

  it.each([
    ['an object', parseJobHandle],
    ['a list', parseJobList],
  ])('is masked in a short text that came in the place of %s', (_, read) => {
    const words = `refused: ${ofTheApp}`;
    expect(() => read(words)).toThrow(/^Expected JSON from renet, got: refused: PASSWORD=⟦secret:/);
    reader.isAi = false;
    expect(() => read(words)).toThrow(`Expected JSON from renet, got: ${words}`);
  });

  it('is no reason to hide a word of a sentence of rdc', () => {
    showError(new CliExitError('AUTH_REQUIRED', 'Set it with --password afterwards.'));
    expect(said).toContain('Set it with --password afterwards.');
  });
});

it('a line without an end is on the screen of a person at once', () => {
  reader.isAi = false;
  createQuietStderrPump().write('Copying 10%');
  expect(said).toBe('Copying 10%');
});
