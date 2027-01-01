import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CommandRequestContext,
  createOutputState,
  noteYes,
  runInRequestContext,
  yesGiven,
} from '../../services/core/request-context.js';
import { askChoice, askConfirm, askInput, askPassword } from '../prompt.js';

describe('utils/prompt askConfirm', () => {
  const originalYes = process.env.REDIACC_YES;
  const originalIsTTY = process.stdin.isTTY;

  beforeEach(() => {
    delete process.env.REDIACC_YES;
  });

  afterEach(() => {
    if (originalYes === undefined) {
      delete process.env.REDIACC_YES;
    } else {
      process.env.REDIACC_YES = originalYes;
    }
    Object.defineProperty(process.stdin, 'isTTY', {
      value: originalIsTTY,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('returns true immediately when REDIACC_YES=1, even without a TTY', async () => {
    process.env.REDIACC_YES = '1';
    Object.defineProperty(process.stdin, 'isTTY', { value: undefined, configurable: true });
    await expect(askConfirm('Delete?')).resolves.toBe(true);
  });

  it('exits with INVALID_ARGUMENTS when stdin is not a TTY and REDIACC_YES is unset', async () => {
    Object.defineProperty(process.stdin, 'isTTY', { value: undefined, configurable: true });
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const errorSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await expect(askConfirm('Delete?')).rejects.toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(2);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Use --yes to auto-confirm'));
    // Whoever passes --yes next has read what for.
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Delete?'));
  });

  it.each([
    ['a password', () => askPassword('Which one?')],
    ['a value', () => askInput('Which one?', /./)],
    ['a choice', () => askChoice('Which one?', [{ name: 'a', value: 'a' }])],
  ])('says that %s is missing, and names no --yes, which does not give it', async (_what, ask) => {
    Object.defineProperty(process.stdin, 'isTTY', { value: undefined, configurable: true });
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    await expect(ask()).rejects.toThrow('process.exit called');
    const said = write.mock.calls.map(([text]) => String(text)).join('');
    expect(said).toContain('required but stdin is not a TTY');
    expect(said).not.toContain('--yes');
  });

  describe('inside a served request', () => {
    const request = (confirmed?: boolean): CommandRequestContext => ({
      output: createOutputState(),
      stdout: [],
      stderr: [],
      ...(confirmed === undefined ? {} : { confirmed }),
    });

    it('a confirmed request answers yes without a prompt', async () => {
      await expect(runInRequestContext(request(true), () => askConfirm('Delete?'))).resolves.toBe(
        true
      );
    });

    it.each([
      ['the environment of the process says yes', '1', undefined],
      ['the daemon was started on a terminal', undefined, true],
    ])('an unconfirmed request is refused with its question although %s', async (_n, yes, tty) => {
      if (yes) process.env.REDIACC_YES = yes;
      Object.defineProperty(process.stdin, 'isTTY', { value: tty, configurable: true });
      const context = request();
      await expect(runInRequestContext(context, () => askConfirm('Delete?'))).rejects.toMatchObject(
        {
          exitCode: 2,
          message: expect.stringMatching(/Delete\?[\s\S]*Use --yes to auto-confirm/),
        }
      );
      expect(context.confirmQuestion).toBe('Delete?');
    });

    it('--yes confirms its own request only, never the process', async () => {
      const context = request();
      await runInRequestContext(context, () => {
        noteYes();
        return Promise.resolve();
      });
      expect(context.confirmed).toBe(true);
      expect(process.env.REDIACC_YES).toBeUndefined();
    });

    it('a yes in the environment of the server is no yes of a served request', async () => {
      vi.stubEnv('REDIACC_YES', '1');
      try {
        expect(yesGiven()).toBe(true);
        const served = () => Promise.resolve(yesGiven());
        expect(await runInRequestContext(request(), served)).toBe(false);
        expect(await runInRequestContext({ ...request(), confirmed: true }, served)).toBe(true);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
