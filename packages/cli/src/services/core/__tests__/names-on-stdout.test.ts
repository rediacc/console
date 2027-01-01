/** A list of file names is clean on a terminal and has every byte of the real name in a pipe. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderContent } from '../../../commands/repo-diff.js';
import { renderRootOwnedDryRun } from '../../../commands/repo-ownership-params.js';
import { setOutputFormat } from '../../../utils/errors.js';
import { writeNames } from '../names-on-stdout.js';
import { createOutputState, runInRequestContext } from '../request-context.js';

const NAME = 'a\u001b[2J\u001b]0;title\u0007\u202eb';
const before = process.stdout.isTTY;
let shown = '';

beforeEach(() => {
  shown = '';
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    shown += String(chunk);
    return true;
  });
});
afterEach(() => {
  process.stdout.isTTY = before;
  setOutputFormat('table');
  vi.restoreAllMocks();
});

const diff = () =>
  renderContent({
    base: 'x',
    target: 'y',
    path: `/${NAME}`,
    binary: true,
    truncated: false,
    old_size: 1,
    new_size: 2,
    identical: false,
  });

describe.each<[string, () => void, string, string]>([
  [
    'repo diff',
    diff,
    `Binary files a/${NAME} and b/${NAME} differ\n`,
    'Binary files a/ab and b/ab differ\n',
  ],
  [
    'ownership --root-owned --dry-run',
    () => renderRootOwnedDryRun('app', 'm1', `${NAME}\n`),
    `${NAME}\n`,
    'ab\n',
  ],
])('%s', (_name, write, raw, clean) => {
  it('is raw in a pipe', () => {
    process.stdout.isTTY = false;
    write();
    expect(shown).toBe(raw);
  });

  it('is clean on a terminal', () => {
    process.stdout.isTTY = true;
    write();
    expect(shown).toBe(clean);
  });
});

describe('names on a terminal stay raw', () => {
  beforeEach(() => {
    process.stdout.isTTY = true;
  });

  it('in a document for a program', () => {
    setOutputFormat('json');
    writeNames(NAME);
    expect(shown).toBe(NAME);
  });

  it('when they are written for whoever sent the request', async () => {
    const context = { output: createOutputState(), stdout: [] as string[], stderr: [] as string[] };
    await runInRequestContext(context, () => {
      writeNames(NAME);
      return Promise.resolve();
    });
    expect([context.stdout.join(''), shown]).toEqual([NAME, '']);
  });
});
