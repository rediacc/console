/**
 * The `rdc serve` shutdown (serve.ts `runShutdown`): a stop that rejects is logged and turns the exit code nonzero,
 * and every stop still runs.
 */

import { describe, expect, it, vi } from 'vitest';
import { outputService } from '../../services/core/output.js';
import { runShutdown } from '../serve.js';

describe('the serve shutdown', () => {
  it('logs a rejecting stop, still runs the others, and yields a nonzero code', async () => {
    const errorLog = vi.spyOn(outputService, 'error').mockImplementation(() => undefined);
    const other = vi.fn().mockResolvedValue(undefined);
    const code = await runShutdown([() => Promise.reject(new Error('key drop failed')), other]);
    expect(code).toBe(1);
    expect(other).toHaveBeenCalledOnce();
    expect(errorLog).toHaveBeenCalledOnce();
    expect(String(errorLog.mock.calls[0][0])).toContain('key drop failed');
    errorLog.mockRestore();
  });

  it('control: every stop resolving yields 0 and no error log', async () => {
    const errorLog = vi.spyOn(outputService, 'error').mockImplementation(() => undefined);
    const code = await runShutdown([() => Promise.resolve(), () => Promise.resolve(1)]);
    expect(code).toBe(0);
    expect(errorLog).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });
});
