/** `rdc plan machines`: which machine a name, a label or a code means, and what is asked before a removal. */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const [WEB, OLD, DB, DB2] = ['a1', 'b2', 'c3c3c3c3dd', 'c3c3c3c3ee'].map((c) => c.padEnd(64, '0'));
const h = vi.hoisted(() => ({
  fetch: vi.fn(),
  confirm: vi.fn(),
  error: vi.fn(),
  reports: [] as string[],
  tokenKind: 'ready',
}));

vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: h.fetch }));
vi.mock('../../services/account/subscription-auth.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSubscriptionTokenState: () => ({ kind: h.tokenKind }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () =>
      Promise.resolve({ state: { machines: { web: { machineCode: WEB, earlierCodes: [OLD] } } } }),
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    print: (text: string) => h.reports.push(text),
    format: (rows: unknown) => JSON.stringify(rows),
    report: (line: string) => h.reports.push(line),
    warn: vi.fn(),
  },
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: h.confirm }));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  handleError: h.error,
}));

import {
  planMachine,
  planMachines,
} from '../../services/account/__tests__/plan-machines-fixture.js';
import { registerPlanMachinesCommands, renderPlanMachines } from '../plan-machines.js';

const VIEW = planMachines({
  machines: [
    planMachine(OLD, { state: 'removed' }),
    planMachine(WEB),
    planMachine(DB, { label: 'database' }),
    planMachine(DB2),
  ],
});

async function run(...args: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerPlanMachinesCommands(program.command('plan'));
  await program.parseAsync(['plan', 'machines', ...args], { from: 'user' });
}
/** The change that was asked for: `[code, action, body]`. */
function change(): unknown[] | undefined {
  const call = h.fetch.mock.calls.find(([, request]) => request?.method === 'POST');
  const parts = /machines\/([^/]+)\/(.+)$/.exec(String(call?.[0]));
  return parts ? [parts[1], parts[2], call?.[1].body] : undefined;
}

describe('rdc plan machines', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.reports.length = 0;
    h.tokenKind = 'ready';
    h.confirm.mockResolvedValue(true);
    h.fetch.mockImplementation((_path: string, request?: { method?: string }) =>
      Promise.resolve(request?.method === 'POST' ? VIEW : { machines: VIEW })
    );
  });

  it.each([
    ['its name in the settings, the current code first', 'web', WEB],
    ['its label on the portal', 'database', DB],
    ['the start of its code', 'B2000000', OLD],
  ])('finds a machine by %s', async (_name, ref, code) => {
    await run('undo', ref);
    expect(change()).toEqual([code, 'undo-removal', {}]);
  });

  it.each([
    ['a code that fits two machines', 'c3c3c3c3', 'several machines'],
    ['a name nobody knows', 'mail', 'No machine "mail"'],
    ['a code too short to tell', 'a100000', 'No machine'],
  ])('refuses %s, and changes nothing', async (_name, ref, text) => {
    await run('remove', ref, '--yes');
    expect(String(h.error.mock.calls[0]?.[0])).toContain(text);
    expect(change()).toBeUndefined();
  });

  it('asks before a removal, saying what it means, and does nothing on a no', async () => {
    h.confirm.mockResolvedValue(false);
    await run('remove', 'web');
    expect(h.confirm.mock.calls[0][0]).toMatch(
      /^Remove web from your plan\? Its place .* 7 days.* 24 hours\.$/
    );
    expect(change()).toBeUndefined();

    h.confirm.mockResolvedValue(true);
    await run('remove', 'web');
    expect(change()).toEqual([WEB, 'remove', {}]);
  });

  it.each([
    ['the day before', -86_400_000, true],
    ['one second before', -1000, true],
    ['at that moment', 0, false],
    ['the day after', 86_400_000, false],
  ])('a removed machine names its return day only until then: %s', async (_name, after, waits) => {
    const returns = Date.parse('2026-12-27T09:00:00.000Z');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(returns + after);
    try {
      const gone = planMachine(OLD, {
        state: 'removed',
        removedAt: '2026-12-20T09:00:00.000Z',
        returnsAt: new Date(returns).toISOString(),
      });
      await renderPlanMachines(planMachines({ machines: [gone] }));
      const text = h.reports.join('\n');
      expect(/back possible from/.test(text)).toBe(waits);
      expect(/can be added again/.test(text)).toBe(!waits);
    } finally {
      clock.mockRestore();
    }
  });

  it('chooses the extra machine, and takes the choice back', async () => {
    await run('extra', 'web');
    expect(change()).toEqual([WEB, 'extra', { extra: true }]);
    h.fetch.mockClear();
    await run('extra', 'web', '--off');
    expect(change()).toEqual([WEB, 'extra', { extra: false }]);
  });

  it('control: without a login it asks the server nothing', async () => {
    h.tokenKind = 'none';
    await run('list');
    expect(h.error).toHaveBeenCalledTimes(1);
    expect(h.fetch).not.toHaveBeenCalled();
  });
});
