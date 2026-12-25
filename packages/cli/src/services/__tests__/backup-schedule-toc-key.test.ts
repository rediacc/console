/**
 * TOC public key install at schedule deploy (F6).
 *
 * The transport is a recording fake of the machine's renet: it answers `toc-key status` and `toc-key install` in the
 * JSON shape private/renet/cmd/renet/backup_toc_key.go emits (tocKeyRecord). Every command and every stdin byte that
 * leaves the CLI is recorded, so "only the public line leaves" is asserted over the whole conversation.
 */

import { deriveTocPublicKeyLine } from '@rediacc/shared/backup/toc-key';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { machineUnitSpecs, type ScheduledStrategy } from '../backup/backup-schedule-targets.js';
import {
  syncTocKeys,
  type TocKeyTarget,
  type TocKeyTransport,
  tocKeyTargetsFor,
  tocKeyWarnings,
} from '../backup/backup-schedule-toc-key.js';

const RENET = '/usr/lib/rediacc/renet';
const G = '10000000-0000-4000-8000-000000000001';
const GRAND = '10000000-0000-4000-8000-0000000000aa';
const SECRET = 'S3cretCredentialValue0123456789abcdef';

const target = (over: Partial<TocKeyTarget> = {}): TocKeyTarget => ({
  ref: 'mail:latest',
  guid: G,
  lineage: GRAND,
  credential: SECRET,
  datastore: WK_DATASTORE_PATH,
  ...over,
});

const publicLine = deriveTocPublicKeyLine(SECRET, GRAND);

interface Call {
  command: string;
  stdin?: string;
}

/** What renet's `toc-key install` answers for a key against what the machine holds. */
function installOutcome(current: string | null, line: string, replace: boolean): string {
  if (current === null) return 'installed';
  if (current.trim() === line.trim()) return 'unchanged';
  return replace ? 'replaced' : 'differs';
}

/** A machine holding `stored` (or nothing). Install answers like renet: unchanged, differs, installed, replaced. */
function fakeMachine(stored: string | null, listingSource = 'keyfile') {
  const calls: Call[] = [];
  let current = stored;
  const answer = (exitCode: number, record: object) => ({
    exitCode,
    stdout: `${JSON.stringify({ guid: G, ...record })}\n`,
  });
  const status = () =>
    answer(0, {
      action: 'status',
      outcome: current === null ? 'absent' : 'present',
      publicKey: current ?? undefined,
      listingSource,
    });
  const install = (command: string) => {
    const line = /--public-key '([^']+)'/.exec(command)?.[1] ?? '';
    const outcome = installOutcome(current, line, command.includes('--replace'));
    if (outcome === 'installed' || outcome === 'replaced') current = line;
    return answer(outcome === 'differs' ? 1 : 0, { action: 'install', outcome });
  };
  const transport: TocKeyTransport = {
    run(command, stdin) {
      calls.push({ command, stdin });
      return Promise.resolve(command.includes('toc-key status') ? status() : install(command));
    },
  };
  return { transport, calls, stored: () => current };
}

describe('syncTocKeys', () => {
  it('installs the derived public half when the machine has no key', async () => {
    const m = fakeMachine(null);
    const [r] = await syncTocKeys(m.transport, RENET, [target()], {});
    expect(r.outcome).toBe('installed');
    expect(m.stored()?.trim()).toBe(publicLine.trim());
    const install = m.calls.find((c) => c.command.includes('toc-key install'));
    expect(install?.command).toContain(`--lineage '${GRAND}'`);
    expect(install?.command).toContain(`--repo '${G}'`);
  });

  it('is silent and makes no write when the stored key equals the derived one', async () => {
    const m = fakeMachine(publicLine);
    const [r] = await syncTocKeys(m.transport, RENET, [target()], {});
    expect(r.outcome).toBe('unchanged');
    expect(m.calls.some((c) => c.command.includes('toc-key install'))).toBe(false);
  });

  it('reports a different key and never overwrites it without --replace', async () => {
    const other = deriveTocPublicKeyLine('another credential value', GRAND);
    const m = fakeMachine(other);
    const [r] = await syncTocKeys(m.transport, RENET, [target()], {});
    expect(r.outcome).toBe('differs');
    expect(m.stored()).toBe(other);
    expect(m.calls.some((c) => c.command.includes('--replace'))).toBe(false);
  });

  it('warns about a repository with no credential and installs nothing', async () => {
    const m = fakeMachine(null);
    const [r] = await syncTocKeys(m.transport, RENET, [target({ credential: undefined })], {});
    expect(r.outcome).toBe('no-credential');
    expect(m.calls).toHaveLength(0);
  });

  it('a dry run reads the machine key, writes nothing and states whether the CLI key equals it', async () => {
    const cases = [
      { stored: null, outcome: 'would-install', equal: undefined },
      { stored: publicLine, outcome: 'unchanged', equal: true },
      {
        stored: deriveTocPublicKeyLine('another credential value', GRAND),
        outcome: 'differs',
        equal: false,
      },
    ] as const;
    for (const c of cases) {
      const m = fakeMachine(c.stored);
      const [r] = await syncTocKeys(m.transport, RENET, [target()], { dryRun: true });
      expect(r.outcome).toBe(c.outcome);
      expect(r.machineKeyEqual).toBe(c.equal);
      expect(m.calls).toHaveLength(1);
      expect(m.calls[0].command).toContain('toc-key status');
      expect(m.calls.some((x) => x.command.includes('toc-key install'))).toBe(false);
      expect(m.stored()).toBe(c.stored);
    }
  });

  it('a dry run with --replace over a different key says it would replace and sends no credential', async () => {
    const m = fakeMachine(deriveTocPublicKeyLine('another credential value', GRAND));
    const [r] = await syncTocKeys(m.transport, RENET, [target()], { dryRun: true, replace: true });
    expect(r.outcome).toBe('would-replace');
    expect(r.machineKeyEqual).toBe(false);
    expect(m.calls.every((x) => x.stdin === undefined)).toBe(true);
  });

  it('reports a repository with a key but neither keyfile nor mount as getting no listing, and stays silent otherwise', async () => {
    for (const stored of [null, publicLine]) {
      const none = await syncTocKeys(fakeMachine(stored, 'none').transport, RENET, [target()], {});
      expect(none[0].listingSource).toBe('none');
      const warnings = tocKeyWarnings(none);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('no file listing');
      for (const source of ['keyfile', 'mount']) {
        const ok = await syncTocKeys(fakeMachine(stored, source).transport, RENET, [target()], {});
        expect(tocKeyWarnings(ok)).toEqual([]);
      }
    }
  });

  it('a dry run over a machine with no key makes no claim that it holds one, while a held key still warns', async () => {
    const keyless = await syncTocKeys(fakeMachine(null, 'none').transport, RENET, [target()], {
      dryRun: true,
    });
    expect(keyless[0].outcome).toBe('would-install');
    expect(tocKeyWarnings(keyless)).toEqual([]);
    const held = await syncTocKeys(fakeMachine(publicLine, 'none').transport, RENET, [target()], {
      dryRun: true,
    });
    expect(held[0].outcome).toBe('unchanged');
    expect(tocKeyWarnings(held)[0]).toContain('holds a listing key');
  });

  it('a status that never answers is unreadable, in a dry run as in a real one, and nothing is installed', async () => {
    for (const dryRun of [true, false]) {
      const calls: string[] = [];
      const transport: TocKeyTransport = {
        run(command) {
          calls.push(command);
          return Promise.resolve({ exitCode: 1, stdout: 'sudo: renet: not found\n' });
        },
      };
      const [r] = await syncTocKeys(transport, RENET, [target()], { dryRun });
      expect(r.outcome).toBe('unreadable');
      expect(r.detail).toContain('renet exited 1');
      expect(calls).toHaveLength(1);
    }
  });

  it('flags a credential shorter than the generated shape, still installing the key', async () => {
    const m = fakeMachine(null);
    const [r] = await syncTocKeys(m.transport, RENET, [target({ credential: 'short' })], {});
    expect(r.outcome).toBe('installed');
    expect(r.weakCredential).toBe(true);
    const [ok] = await syncTocKeys(fakeMachine(null).transport, RENET, [target()], {});
    expect(ok.weakCredential).toBe(false);
  });

  it('sends nothing but the public line: the credential appears in no command and no stdin of the deploy path', async () => {
    for (const stored of [null, publicLine, deriveTocPublicKeyLine('x', GRAND)]) {
      const m = fakeMachine(stored);
      await syncTocKeys(m.transport, RENET, [target()], {});
      for (const c of m.calls) {
        expect(c.command).not.toContain(SECRET);
        expect(c.stdin ?? '').not.toContain(SECRET);
        expect(c.stdin).toBeUndefined();
      }
    }
  });

  it('--replace carries the credential on stdin only, and only into the install verb', async () => {
    const m = fakeMachine(deriveTocPublicKeyLine('old credential value', GRAND));
    const [r] = await syncTocKeys(m.transport, RENET, [target()], { replace: true });
    expect(r.outcome).toBe('replaced');
    const withStdin = m.calls.filter((c) => c.stdin !== undefined);
    expect(withStdin).toHaveLength(1);
    expect(withStdin[0].stdin).toBe(SECRET);
    expect(withStdin[0].command).toContain('toc-key install');
    expect(withStdin[0].command).toContain('--password-stdin');
    expect(withStdin[0].command).not.toContain(SECRET);
  });

  it('one repository failing does not stop the next', async () => {
    const m = fakeMachine(null);
    const flaky: TocKeyTransport = {
      run(command, stdin) {
        if (command.includes(`'${G}'`)) return Promise.reject(new Error('ssh dropped'));
        return m.transport.run(command, stdin);
      },
    };
    const results = await syncTocKeys(
      flaky,
      RENET,
      [target(), target({ guid: '10000000-0000-4000-8000-000000000002', ref: 'b:latest' })],
      {}
    );
    expect(results.map((r) => r.outcome)).toEqual(['unreadable', 'installed']);
  });
});

describe('tocKeyTargetsFor', () => {
  const FORK = '10000000-0000-4000-8000-000000000002';
  const config = {
    resources: {
      machines: { m1: { ip: '10.0.0.1', user: 'u', datastore: WK_DATASTORE_PATH } },
      repositories: {
        mail: {
          placement: { machine: 'm1' },
          grand: 'latest',
          tags: {
            latest: { repositoryGuid: G, credential: SECRET },
            trial: { repositoryGuid: FORK, credential: SECRET, grandGuid: G },
          },
        },
      },
    },
  } as unknown as Parameters<typeof machineUnitSpecs>[1];
  const strategy: ScheduledStrategy = {
    destinations: [{ name: 'c', kind: 'hosted-service' }],
    schedule: '0 2 * * *',
  };

  it('takes the lineage from grandGuid, else the repository GUID, for every repo in scope', () => {
    const targetsOf = (more: Partial<ScheduledStrategy>) =>
      tocKeyTargetsFor(
        config,
        'm1',
        machineUnitSpecs([{ name: 's', config: { ...strategy, ...more } }], config, 'm1')
      );
    const rows = (more: Partial<ScheduledStrategy>) =>
      targetsOf(more).map((t) => [t.ref, t.lineage, t.datastore]);
    expect(rows({})).toEqual([['mail:latest', G, WK_DATASTORE_PATH]]);
    expect(rows({ includeForks: true })).toEqual([
      ['mail:latest', G, WK_DATASTORE_PATH],
      ['mail:trial', G, WK_DATASTORE_PATH],
    ]);
    expect(targetsOf({})[0].credential).toBe(SECRET);
  });
});
