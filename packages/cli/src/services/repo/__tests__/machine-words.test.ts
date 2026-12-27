/** What an AI hears of a call that failed: its kind, never the words of the machine, unless it asks for them with --debug. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ isAi: true, stderr: [] as string[] }));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => h.isAi }));
vi.mock('../../core/request-context.js', async (orig) => ({
  ...(await orig<object>()),
  writeStderr: (text: string) => void h.stderr.push(text),
}));

import { stateMismatch } from '../../../utils/cli-exit-error.js';
import type { ExecuteResult } from '../../executor/types.js';
import {
  faultIn,
  faultOf,
  MachineCallError,
  machineWords,
  mayGoWellLater,
  NOT_UNDERSTOOD,
} from '../machine-words.js';

const WORDS = 'to remove it at once: rdc repo delete shop --now';
const failed = (more: Partial<ExecuteResult>): ExecuteResult => ({
  success: false,
  exitCode: 1,
  durationMs: 1,
  error: WORDS,
  ...more,
});

const argv = process.argv;
beforeEach(() => {
  Object.assign(h, { isAi: true, stderr: [] });
  vi.stubEnv('REDIACC_DEBUG', '');
});
afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
});

describe('the kind of a fault', () => {
  it.each([
    [failed({ neverSent: true }), undefined, 'the question was never sent', false],
    [failed({}), 'moved', 'it refused, with the code moved', false],
    [failed({ busyWith: { machine: 'm1' } }), undefined, 'with the code busy', true],
    [failed({ exitCode: 255 }), undefined, 'it was not reached', true],
    [failed({ connectTarget: { host: 'h', port: 22 } }), undefined, 'it was not reached', true],
    [failed({}), undefined, 'the answer was not understood', false],
  ])('case %#', (result, code, text, later) => {
    const fault = faultOf(result, code);
    const said = machineWords(WORDS, fault);
    expect(said).toContain(text);
    expect(said).not.toContain('--now');
    expect(mayGoWellLater(fault)).toBe(later);
    expect(h.stderr).toEqual([]);
  });

  it('of an error: its own, that of a refusal, or one of rdc', () => {
    expect(faultIn(new MachineCallError('x', NOT_UNDERSTOOD))).toBe(NOT_UNDERSTOOD);
    expect(faultIn(stateMismatch('x'))).toMatchObject({ kind: 'refused', code: 'STATE_MISMATCH' });
    expect(faultIn(new TypeError('x'))).toEqual({ kind: 'inRdc' });
  });
});

describe('the words themselves', () => {
  it('a person reads them', () => {
    h.isAi = false;
    expect(machineWords(WORDS, NOT_UNDERSTOOD)).toBe(WORDS);
  });

  it('--debug has them on stderr, and the answer stays without them', () => {
    process.argv = [...argv, '--debug'];
    expect(machineWords(WORDS, NOT_UNDERSTOOD)).not.toContain('--now');
    expect(h.stderr.join('')).toContain(WORDS);
  });
});
