import { expect, test } from '@playwright/test';
import { TEST_TEAM, TEST_USER } from '../../constants';
import { chunkVerbs, type SnapshotRecord } from '../backupStorage';
import type { CliRunner } from '../CliRunner';
import type { RenetFunctionsTestRunner } from '../renet-functions/RenetFunctionsTestRunner';
import { VaultBuilder } from '../vault/VaultBuilder';
import {
  type CliEnvelope,
  DS,
  failureText,
  M1,
  type ProvisionedRepo,
  parseSnapshotRecord,
  provisionRepo,
  repoIdentity,
  unmountRepo,
} from './chunkCliHarness';

/**
 * Exact browse (agent/plans/PLAN-backup-toc-exact-opt-in.md X8): a password-mounted repository with autostart off, and a
 * container that writes all the time. The reference of every comparison is the snapshot itself, restored under a new
 * name and mounted, which replays its journal.
 *
 *   OFF, the default and after disable: the listing is walked from the live mount and differs from the restored
 *     repository, which is what proves the comparison can fail.
 *   ON, after enable and a remount: the hot and the cold listing equal the restored repository in name, size and mtime.
 *
 * Suite 27 (tests/27-backup-browse-at.test.ts) registers these tests, because they need its worker, account server and
 * chunk store. Suite 25 has neither of the last two, and its lane fails on a skip.
 */

interface Listing {
  listingSource?: string;
  truncated?: boolean;
  entries: { path: string; type: string; size: number; modTime: string }[];
}

interface ExactBrowseStatus {
  enabled: boolean;
  keyActive: boolean;
  cryptsetupOk: boolean;
}

/** The last stdout line that is a listing; the verbs print one JSON object. */
function parseListing(stdout: string): Listing {
  const line = stdout
    .split('\n')
    .reverse()
    .find((l) => l.trim().startsWith('{') && l.includes('"entries"'));
  if (!line) throw new Error(`no listing on stdout:\n${stdout.slice(-800)}`);
  return JSON.parse(line) as Listing;
}

/** What two listings of the same files must agree on: name, type, size and the full-precision mtime. */
const comparable = (listing: Listing): string[] =>
  listing.entries.map((e) => `${e.path} ${e.type} ${e.size} ${e.modTime}`);

/**
 * The writer's compose file: 50 files rewritten in turn and a new name now and then, so names, sizes and mtimes all move and the image hardly grows.
 * No file goes away, because the live walk fails on a file that vanishes while it runs.
 */
export const writerCompose = (container: string): string =>
  [
    'services:',
    '  writer:',
    '    image: alpine:3.20',
    `    container_name: ${container}`,
    '    network_mode: host',
    '    volumes:',
    '      - ./data:/data',
    `    command: sh -c 'i=0; while true; do i=$$((i+1)); echo $$i > /data/f$$((i%50)); [ $$((i%100)) -eq 0 ] && touch /data/n$$i; sleep 0.01; done'`,
    '',
  ].join('\n');

/**
 * Look for keyctl on a worker and install its package where the image has none; apt, dnf and zypper all call it keyutils.
 * Ends with 0 only when the program is there. renet itself asks the kernel without it, so no setup of a machine brings it.
 */
export const BRING_KEYCTL = [
  'command -v keyctl >/dev/null || {',
  'if command -v apt-get >/dev/null; then sudo timeout 300 apt-get update -qq;',
  'sudo DEBIAN_FRONTEND=noninteractive timeout 300 apt-get -o DPkg::Lock::Timeout=200 install -y -qq keyutils;',
  'elif command -v dnf >/dev/null; then sudo timeout 300 dnf install -y -q keyutils;',
  'else sudo timeout 300 zypper --non-interactive install keyutils; fi; };',
  'command -v keyctl',
].join(' ');

/** Register the exact-browse tests inside suite 27,on the CLI and the worker its own `beforeAll` sets up. */
export function registerExactBrowseTests(host: {
  cli: () => CliRunner;
  worker: () => RenetFunctionsTestRunner;
}): void {
  test.describe
    .serial('exact browse of a password-mounted repository', () => {
      const stamp = Date.now();
      const REPO_NAME = `e2ebk-exact-${String(stamp).slice(-8)}`;
      const container = `e2ebk-exact-writer-${stamp}`;

      let cli: CliRunner;
      let w1: RenetFunctionsTestRunner;
      let repo: ProvisionedRepo;
      const restoredNames: string[] = [];

      const keyName = (): string => `rediacc:vk:${repo.guid}`;
      const keySearch = () =>
        w1.executeViaBridge(
          `sudo keyctl search @u logon '${keyName()}' && echo found || echo gone`
        );

      /** Mount with the passphrase in the vault file, never on a command line: the bridge runner logs every command. */
      const mount = async (target: ProvisionedRepo): Promise<void> => {
        const out = await w1.executeWithVault(
          'repository_mount',
          new VaultBuilder()
            .withFunction('repository_mount')
            .withTeam(TEST_TEAM)
            .withRepository(target.guid, target.guid, Number(target.networkId))
            .withRepositoryCredential(target.guid, target.credential)
            .withMachine(w1.getTargetVM(), TEST_USER, DS)
            .withDatastore(DS)
            .withParams({ network_id: Number(target.networkId) })
        );
        expect(out.code, `mounting ${target.guid}: ${w1.getCombinedOutput(out).slice(-800)}`).toBe(
          0
        );
      };

      /** Start the writer and wait until it writes: a listing compared without it would prove nothing. */
      const startWriter = async (): Promise<void> => {
        const up = await w1.repositoryUp(repo.guid, DS, repo.networkId);
        expect(up.code, `repository up: ${w1.getCombinedOutput(up).slice(-800)}`).toBe(0);
        const counter = `sudo cat "${DS}/mounts/${repo.guid}/data/f0" 2>/dev/null`;
        const first = (await w1.executeViaBridge(counter)).stdout.trim();
        await expect
          .poll(async () => (await w1.executeViaBridge(counter)).stdout.trim(), {
            message: 'the writer container does not write',
            timeout: 120_000,
          })
          .not.toBe(first);
      };

      const remount = async (): Promise<void> => {
        const down = await w1.repositoryDown(repo.guid, DS, repo.networkId);
        expect(down.code, `repository down: ${w1.getCombinedOutput(down).slice(-800)}`).toBe(0);
        await unmountRepo(w1, repo);
        await mount(repo);
        await startWriter();
      };

      const snapshot = async (...flags: string[]): Promise<string> => {
        const run = await w1.executeViaBridge(
          `sudo renet ${chunkVerbs().run} --repo "${repo.guid}" --datastore "${DS}" ${flags.join(' ')}`
        );
        expect(run.code, `snapshot run: ${w1.getCombinedOutput(run).slice(-800)}`).toBe(0);
        const record = run.stdout
          .split('\n')
          .map((line) => parseSnapshotRecord(line))
          .find((r): r is SnapshotRecord => r !== undefined);
        expect(record?.snapshotId, `no snapshot record:\n${run.stdout.slice(-800)}`).toBeTruthy();
        return record?.snapshotId ?? '';
      };

      /** The sealed listing, read with the verb itself: `rdc backup browse --at` rows do not carry its source. */
      const storedListing = async (snapshotId: string): Promise<Listing> => {
        const out = await w1.executeViaBridge(
          `sudo renet backup browse-at --datastore "${DS}" --repo "${repo.guid}" ` +
            `--lineage "${repo.guid}" --at '${snapshotId}' --limit 0 --password-stdin`,
          undefined,
          { stdin: `${repo.credential}\n` }
        );
        expect(out.code, `browse-at: ${w1.getCombinedOutput(out).slice(-800)}`).toBe(0);
        return parseListing(out.stdout);
      };

      /** The files the snapshot really holds: restored under a new name, mounted (which replays the journal) and listed. */
      const restoredListing = async (snapshotId: string): Promise<Listing> => {
        const name = `${REPO_NAME}-r${restoredNames.length + 1}`;
        restoredNames.push(name);
        const restore = await cli.run([
          'backup',
          'restore',
          `${REPO_NAME}@${M1}`,
          '--as',
          name,
          '-m',
          M1,
          '--at',
          snapshotId,
        ]);
        expect(restore.code, `backup restore: ${failureText(restore, 1200)}`).toBe(0);
        const restored = repoIdentity(cli, name);
        await mount(restored);
        try {
          const out = await w1.executeViaBridge(
            `sudo renet backup browse --datastore "${DS}" --repo "${restored.guid}" --limit 0`
          );
          expect(out.code, `browse: ${w1.getCombinedOutput(out).slice(-800)}`).toBe(0);
          return parseListing(out.stdout);
        } finally {
          await unmountRepo(w1, restored);
        }
      };

      const status = async (): Promise<ExactBrowseStatus> => {
        const { result, json } = await cli.runJson<CliEnvelope<ExactBrowseStatus>>([
          'repo',
          'exact-browse',
          'status',
          `${REPO_NAME}@${M1}`,
        ]);
        expect(result.code, `exact-browse status: ${failureText(result, 800)}`).toBe(0);
        expect(json?.data, 'exact-browse status printed no record').toBeTruthy();
        return json?.data as ExactBrowseStatus;
      };

      /** The writer's files are in the reference, so an empty or idle repository never compares as equal. */
      const expectWriterFiles = (listing: Listing): void => {
        expect(listing.truncated ?? false, 'the reference listing is truncated').toBe(false);
        expect(listing.entries.map((e) => e.path)).toContain('/data/f0');
      };

      const expectLiveMountListingDiffers = async (snapshotId: string): Promise<void> => {
        const stored = await storedListing(snapshotId);
        expect(stored.listingSource).toBe('live-mount');
        const restored = await restoredListing(snapshotId);
        expectWriterFiles(restored);
        expect(
          comparable(stored),
          'the live-mount listing equals the restored repository although a writer ran, so the comparison cannot fail'
        ).not.toEqual(comparable(restored));
      };

      const expectExactListing = async (snapshotId: string): Promise<void> => {
        const stored = await storedListing(snapshotId);
        expect(stored.listingSource).toBe('staged');
        const restored = await restoredListing(snapshotId);
        expectWriterFiles(restored);
        expect(comparable(stored)).toEqual(comparable(restored));
      };

      test.beforeAll(async () => {
        w1 = host.worker();
        cli = host.cli();
        // Before any search: one that cannot run answers `gone`, which is what the first test expects.
        const keyctl = await w1.executeViaBridge(BRING_KEYCTL, 660_000);
        expect(
          keyctl.code,
          `the worker has no keyctl, and its package keyutils could not be installed: ${failureText(keyctl, 800)}`
        ).toBe(0);
        repo = await provisionRepo(cli, w1, REPO_NAME, M1);

        const compose = writerCompose(container);
        const rediaccfile =
          'up() {\n    renet compose -- up -d\n}\n\ndown() {\n    renet compose -- down\n}\n';
        await w1.daemonSetup(repo.networkId).catch(() => undefined);
        await mount(repo);
        for (const [name, content] of [
          ['docker-compose.yml', compose],
          ['Rediaccfile', rediaccfile],
        ]) {
          const wrote = await w1.writeFileToRepository(repo.guid, name, content, DS);
          expect(wrote.code, `writing ${name}: ${w1.getCombinedOutput(wrote)}`).toBe(0);
        }
        await startWriter();
      });

      test.afterAll(async () => {
        await cli.run(['repo', 'exact-browse', 'disable', `${REPO_NAME}@${M1}`]).catch(() => null);
        for (const name of [...restoredNames, REPO_NAME]) {
          await cli.run(['repo', 'delete', name, '--now', '-y']).catch(() => undefined);
        }
      });

      test('1. off by default: no key, and the listing comes from the live mount and is not exact', async () => {
        const before = await status();
        expect(before).toMatchObject({ enabled: false, keyActive: false });
        expect(before.cryptsetupOk, 'the worker needs cryptsetup 2.7 or newer').toBe(true);
        expect((await keySearch()).stdout).toContain('gone');
        await expectLiveMountListingDiffers(await snapshot());
      });

      test('2. enable without a terminal and without --yes is refused and changes nothing', async () => {
        // Every command of the runner has REDIACC_YES=1, which is --yes, so this one runs without it.
        const child = cli.spawn(['repo', 'exact-browse', 'enable', `${REPO_NAME}@${M1}`], {
          REDIACC_YES: undefined,
        });
        let output = '';
        child.stdout?.resume();
        child.stderr?.on('data', (d: Buffer) => {
          output += d.toString();
        });
        const code = await new Promise<number | null>((resolve, reject) => {
          child.on('error', reject);
          child.on('close', resolve);
        });
        expect(code, `enable ran with nobody to confirm it: ${output.slice(-800)}`).not.toBe(0);
        expect(output, 'the refusal is the missing confirmation').toContain(
          'Confirmation required'
        );
        expect(await status()).toMatchObject({ enabled: false, keyActive: false });
      });

      test('3. on, after a remount: the hot and the cold listing equal the restored repository', async () => {
        const enabled = await cli.run([
          'repo',
          'exact-browse',
          'enable',
          `${REPO_NAME}@${M1}`,
          '--yes',
        ]);
        expect(enabled.code, `enable: ${failureText(enabled, 800)}`).toBe(0);
        await remount();
        expect(await status()).toMatchObject({ enabled: true, keyActive: true });
        // The positive half of the two `gone` searches: a search that can never find the key would pass them.
        const linked = await keySearch();
        expect(linked.stdout, `keyctl search: ${linked.stderr.slice(-400)}`).toContain('found');

        await expectExactListing(await snapshot());
        await expectExactListing(await snapshot('--cold'));
      });

      test('4. a wrong key never opens the staged copy: the listing falls back to the live mount', async () => {
        // Same name and length, other bytes: dm-crypt accepts the key, the decrypted filesystem does not mount.
        const wrong = await w1.executeViaBridge(
          `sudo keyctl add logon '${keyName()}' '${'x'.repeat(64)}' @u`
        );
        expect(wrong.code, `keyctl add: ${w1.getCombinedOutput(wrong)}`).toBe(0);
        const stored = await storedListing(await snapshot());
        expect(stored.listingSource).toBe('live-mount');
        expectWriterFiles(stored);
      });

      test('5. disable removes the key at once, and the listing is the live walk again', async () => {
        const disabled = await cli.run(['repo', 'exact-browse', 'disable', `${REPO_NAME}@${M1}`]);
        expect(disabled.code, `disable: ${failureText(disabled, 800)}`).toBe(0);
        expect(await status()).toMatchObject({ enabled: false, keyActive: false });
        expect((await keySearch()).stdout).toContain('gone');
        await expectLiveMountListingDiffers(await snapshot());
      });
    });
}
