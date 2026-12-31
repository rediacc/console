import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  notChecked: vi.fn(),
  found: vi.fn(),
  info: vi.fn(),
}));
vi.mock('../../../services/core/output.js', () => ({
  outputService: m,
}));

const { runContainerHealthCheck } = await import('../status-checks.js');
const check = (repositories: object[], containers: object = { containers: [] }) =>
  runContainerHealthCheck(
    { repositories, containers } as unknown as ListResult,
    'table',
    (id) => id
  );

beforeEach(() => vi.clearAllMocks());

describe('--health-check', () => {
  it('does not call all containers healthy when an app could not be read whole', () => {
    check([{ name: 'g', look_error: 'cut' }]);
    expect(m.success).not.toHaveBeenCalled();
    expect(m.error).toHaveBeenCalledTimes(1);
    expect(m.notChecked).toHaveBeenCalledWith(2, expect.stringMatching(/not known/));
  });

  it('names the unhealthy one and that another is not known', () => {
    const web = { name: 'web', repository: 'g', health: { status: 'unhealthy' } };
    check([{ name: 'g', look_error: 'cut' }], { containers: [web] });
    expect(m.error).toHaveBeenCalledTimes(2);
    expect(m.info).toHaveBeenCalledWith(expect.stringContaining('web'));
    expect(m.notChecked).toHaveBeenCalledWith(2, expect.stringMatching(/could not look.* 1 /));
    expect(m.found).not.toHaveBeenCalled();
    check([{ name: 'g' }], { containers: [web] });
    expect(m.found).toHaveBeenCalledWith(2, expect.any(String));
    expect(m.notChecked).toHaveBeenCalledTimes(1);
  });

  it('control: it does when each has answered', () => {
    check([{ name: 'g' }]);
    expect(m.success).toHaveBeenCalledTimes(1);
    expect(m.notChecked).not.toHaveBeenCalled();
  });
});
