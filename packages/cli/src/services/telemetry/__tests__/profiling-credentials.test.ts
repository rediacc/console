/** The profiler logs in with what the account server handed out; without that it does not start. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const profiling = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock('../profiling.js', () => ({
  startProfiling: profiling.start,
  stopProfiling: profiling.stop,
}));

import { telemetryService } from '../telemetry.js';

afterEach(() => telemetryService.setRuntimeOtlpCredentials(null));

describe('profiling credentials', () => {
  it('are the fetched ones, and none means no profiling', () => {
    telemetryService.setRuntimeOtlpCredentials(null);
    telemetryService.startProfiling('repo list');
    expect(profiling.start).not.toHaveBeenCalled();
    telemetryService.setRuntimeOtlpCredentials({ user: 'region-user', pass: 'region-pass' });
    telemetryService.startProfiling('repo list');
    expect(profiling.start).toHaveBeenCalledWith('repo list', {
      user: 'region-user',
      pass: 'region-pass',
    });
  });

  it('do not stand in the source', () => {
    const source = readFileSync(new URL('../profiling.ts', import.meta.url), 'utf8');
    expect(/basicAuth(User|Password): ['"`]/.test(source)).toBe(false);
  });
});
