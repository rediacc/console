/** One store holds one destination of a strategy: `strategy set` says so before it writes, in the words of `strategy bind`. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackupStrategyConfig, BackupStrategyDestination } from '../../types/index.js';

const h = vi.hoisted(() => ({ writes: 0, warned: [] as string[] }));
let strategy: BackupStrategyConfig;

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getBackupStrategy: () => Promise.resolve(strategy),
    setBackupStrategy: () => Promise.resolve(void h.writes++),
    addBackupDestination: (_name: string, dest: BackupStrategyDestination) => {
      h.writes++;
      const old = strategy.destinations.find((d) => d.name === dest.name);
      const others = strategy.destinations.filter((d) => d.name !== dest.name);
      strategy = { ...strategy, destinations: [...others, { ...old, ...dest }] };
      return Promise.resolve();
    },
    getLocalConfig: () => Promise.resolve({ machines: {} }),
  },
}));
vi.mock('../../services/backup/backup-retention.js', async (orig) => ({
  ...(await orig<object>()),
  hasAccountToken: () => false,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    // Without a sign-in, `set` warns about the rules of a replica as well.
    warn: (text: string) => void (text.includes('scheduled') && h.warned.push(text)),
  },
}));

const { applyBackupStrategyOptions, assertStrategyBindable } = await import(
  '../backup-strategy.js'
);

const dest = (name: string, more: object = {}): BackupStrategyDestination =>
  ({ kind: 'hosted-service', name, ...more }) as BackupStrategyDestination;
const holds = (...destinations: BackupStrategyDestination[]): void => {
  strategy = { schedule: '0 3 * * *', destinations };
};
const said = (action: Promise<unknown>): Promise<string> =>
  action.then(
    () => '',
    (error: Error) => error.message
  );

beforeEach(() => {
  h.writes = 0;
  h.warned = [];
  holds(dest('primary'), dest('offsite', { target: 'eu-west' }));
});

describe('a destination that takes the store of another one', () => {
  it('is refused with both names, before anything is written', async () => {
    const text = await said(
      applyBackupStrategyOptions('shopu', {
        destination: 'second',
        target: 'home',
        cron: '0 4 * * *',
      })
    );
    expect(text).toContain('The destinations "primary" and "second" both name the target "home".');
    expect(text).toContain('Nothing was changed.');
    expect(h.writes).toBe(0);
  });

  it('is refused without --target too, since that means home', async () => {
    expect(await said(applyBackupStrategyOptions('shopu', { destination: 'second' }))).toContain(
      '"primary" and "second"'
    );
    expect(h.writes).toBe(0);
  });

  it('is refused when it moves there, and when it is turned on there', async () => {
    expect(
      await said(applyBackupStrategyOptions('shopu', { destination: 'offsite', target: 'home' }))
    ).toContain('"primary" and "offsite"');
    holds(dest('primary'), dest('second', { enabled: false }));
    expect(
      await said(applyBackupStrategyOptions('shopu', { destination: 'second', enable: true }))
    ).toContain('"primary" and "second"');
    expect(h.writes).toBe(0);
  });

  it('is refused in a dry run as well', async () => {
    const dry = { destination: 'second', target: 'home', dryRun: true };
    expect(await said(applyBackupStrategyOptions('shopu', dry))).toContain('"primary"');
  });

  it('hears the same words from bind', async () => {
    const words = await said(applyBackupStrategyOptions('shopu', { destination: 'second' }));
    holds(dest('primary'), dest('second'));
    const bind = await said(assertStrategyBindable('shopu'));
    expect(bind).toBe(
      `Strategy "shopu" was not bound, because it cannot be scheduled as it is. ${words.replace(' Nothing was changed.', '')}`
    );
  });
});

describe('what stays possible', () => {
  it('two destinations change places when one is turned off first', async () => {
    const set = (options: object) => applyBackupStrategyOptions('shopu', options);
    await set({ destination: 'offsite', disable: true });
    await set({ destination: 'primary', target: 'eu-west' });
    await set({ destination: 'offsite', target: 'home', enable: true });
    expect(Object.fromEntries(strategy.destinations.map((d) => [d.name, d.target]))).toEqual({
      primary: 'eu-west',
      offsite: 'home',
    });
    expect(await said(assertStrategyBindable('shopu'))).toBe('');
  });

  it('a pair that shares a store already takes another option, and one of them can leave it', async () => {
    holds(dest('primary'), dest('second'));
    await applyBackupStrategyOptions('shopu', { destination: 'second', bwlimit: '6M' });
    await applyBackupStrategyOptions('shopu', { destination: 'second', target: 'eu-west' });
    expect(await said(assertStrategyBindable('shopu'))).toBe('');
  });

  it('a third store', async () => {
    await applyBackupStrategyOptions('shopu', { destination: 'third', target: 'us-east' });
    expect(h.writes).toBe(1);
    expect(h.warned).toEqual([]);
  });
});

describe('a replica whose source is not there yet', () => {
  it('is saved, with the command that comes next', async () => {
    holds();
    const copy = { destination: 'copy', target: 'eu-west', replicateFrom: 'home' };
    await applyBackupStrategyOptions('shopu', copy);
    expect(h.warned).toHaveLength(1);
    expect(h.warned[0]).toContain('is saved and cannot be scheduled as it is now');
    expect(h.warned[0]).toMatch(
      /Next: rdc backup strategy set shopu --destination <name> --target home$/
    );
    // Control: with its source it is said no more.
    h.warned = [];
    await applyBackupStrategyOptions('shopu', { destination: 'primary' });
    expect(h.warned).toEqual([]);
  });

  it('is named when its source is turned off, and a copy of a copy gets another source', async () => {
    holds(dest('primary'), dest('copy', { mode: 'replicate', from: 'home', target: 'eu-west' }));
    await applyBackupStrategyOptions('shopu', { destination: 'primary', disable: true });
    expect(h.warned.join()).toContain('--target home');
    h.warned = [];
    await applyBackupStrategyOptions('shopu', { destination: 'primary', enable: true });
    await applyBackupStrategyOptions('shopu', {
      destination: 'again',
      target: 'us-east',
      replicateFrom: 'eu-west',
    });
    expect(h.warned.join()).toMatch(/--destination again --replicate-from <storeId>$/);
  });
});
