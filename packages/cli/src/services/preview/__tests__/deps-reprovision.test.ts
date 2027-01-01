/** What `rdc preview leave` takes from the end of the child `machine setup`. */

import { describe, expect, it, vi } from 'vitest';
import { afterReprovision } from '../deps.js';

vi.mock('../../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => false,
}));

const answer = (code: string) =>
  JSON.stringify({
    success: false,
    errors: [
      {
        code,
        message: "The app 'shop' does not run now.",
        next: { summary: 's', options: [{ description: 'Start', run: 'rdc repo up shop@vm1' }] },
      },
    ],
  });

describe('afterReprovision', () => {
  it('counts the server as switched back when only an app is not back, and names it with its command', () => {
    expect(
      afterReprovision(
        { code: 1, stdout: answer('APP_NOT_BACK'), stderrTail: '' },
        { machine: 'vm1', slot: 'changed' }
      )
    ).toEqual({
      status: 'switched',
      detail: "The app 'shop' does not run now.\nStart: rdc repo up shop@vm1",
    });
  });

  it('leaves it on the list when the setup itself failed', () => {
    const failed = { code: 1, stdout: answer('GENERAL_ERROR'), stderrTail: 'no sudo' };
    const result = afterReprovision(failed, { machine: 'vm1', slot: 'missing' });
    expect(result.status).toBe('unreachable');
    expect(result.detail).toContain('no sudo');
    expect(
      afterReprovision({ code: 0, stdout: '', stderrTail: '' }, { machine: 'vm1', slot: 'missing' })
    ).toEqual({
      status: 'switched',
    });
  });
});
