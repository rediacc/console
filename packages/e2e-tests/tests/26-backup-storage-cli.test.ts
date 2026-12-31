import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  ACCOUNT_SERVER,
  accountPrereqs,
  bothChannels,
  type CliEnvelope,
  DS,
  engineVerbPresent,
  ensureDatastore,
  failureText,
  guidsBesides,
  localHelp,
  loginCli,
  M1,
  M2,
  type ProvisionedRepo,
  parseSnapshotRecord,
  provisionRepo,
  registerMachines,
  repoIdentity,
  restoreLedger,
  seam,
  unmountRepo,
  workers,
} from '../src/utils/backup/chunkCliHarness';
import { corruptStoredChunk, storeAccessFromEnv } from '../src/utils/backup/chunkCorruption';
import {
  counterLogViolations,
  distinctStreams,
  newGuidViolations,
  restoreRecordsOf,
  retentionSweepViolations,
  scheduleServiceUnit,
  seededRestoreViolations,
} from '../src/utils/backup/chunkScenarios';
import { teardownRepos } from '../src/utils/backup/repoTeardown';
import {
  type BackupManifest,
  type BackupUsage,
  chunkVerbs,
  incrementalViolations,
  manifestChainViolations,
  type SnapshotRecord,
  snapshotRecordViolations,
  usageViolations,
  verbIsRegistered,
} from '../src/utils/backupStorage';
import { CliRunner } from '../src/utils/CliRunner';
import {
  announcePrerequisites,
  type PrerequisiteVerdict,
  resolvePrerequisites,
} from '../src/utils/declaredSkip';
import { assertLandlockSelected } from '../src/utils/landlock';
import { installRepoLicence } from '../src/utils/licence';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';

/** `rdc backup verify --store -o json`: the server re-hashed every chunk the lineage references. */
interface StoreVerifyVerdict {
  lineageGuid: string;
  checked: number;
  missing: string[];
  corrupt: string[];
}

/**
 * Suite 26 — the chunk-store backup path from the CLI and the control plane.
 *
 * THREE tiers, split by what each one needs to exist:
 *
 *   ACCOUNT tier — an account server and an api token carrying `backup:read`.
 *     No VMs. Drives `rdc backup usage` / `rdc backup manifests` and the
 *     over-quota surface, using the server's own `/test/seed-backup-ledger`
 *     seam to plant byte counts instead of uploading real data.
 *   ENGINE tier — that PLUS a two-worker fleet PLUS a renet that registers the
 *     chunk-store run verb. Seed upload, incremental upload, deep verify, and
 *     the quota refusal. Runnable since `renet backup snapshot` landed
 *     (2026-08-14).
 *   RESTORE tier — that PLUS a download path, which landed 2026-08-14
 *     (`renet backup restore`). Kept separate precisely so the engine tier
 *     going green never implies the restore was proven.
 *
 * ## Fail-closed, and probed rather than claimed
 *
 * Each tier resolves through `declaredSkip`: present -> run, absent WITH a
 * declared reason -> loud skip on stderr, absent with no declaration -> RED.
 * The engine and restore tiers do NOT take a version string or an env var as
 * evidence that a verb exists: they execute `renet backup --help` against the
 * local binary the harness deploys, and their first test re-runs that probe on
 * the MACHINE. A tier that lit up because someone exported a variable could go
 * green on a fleet that cannot run it.
 *
 * Both tiers' argv is now FACT, read off the built binary. The engine tier:
 * `--repo --datastore --cell-bytes --parallelism --bwlimit --dry-run
 * --reseed`. The restore tier: `--repo --datastore --lineage --at
 * --parallelism --bwlimit --dry-run`, confirmed 2026-08-14 when the download
 * verb landed. Nothing in this file is derived from the design any more.
 *
 * ## The repository comes from the CLI, because only the CLI licenses it
 *
 * Every tier that touches a repo creates it with `rdc repo create`, never with
 * the bridge's `repository_create`. This is not a style choice and it is what
 * kept this suite from EVER running: `renet backup snapshot` and `renet backup
 * restore` both load the installed repository license first and refuse without
 * one ("no installed repository license: no license data"), and the only thing
 * that installs one is the CLI's `ensureRepoLicenseForProvisioning`
 * (local-executor.ts). A bridge-created repo has no license, so the seed upload
 * failed before any assertion could run. The CLI creates the repo here,
 * and `provisionRepo` VERIFIES the license landed with
 * `renet repository license-status` rather than trusting the exit code.
 *
 * A CLI-created repo also mints its OWN guid, credential and network id, so
 * nothing in this file may assume a fixed guid: all three are read back out of
 * the config file the CLI just wrote.
 *
 * ## Why this file is not in the default CI run
 *
 * The E2E Workers job runs `--fail-on-skip`: a skipped test there is a job
 * failure. Every tier here needs something that job does not have, so the
 * project is gated behind `BACKUP_STORAGE_SUITE=1` and collects nothing in CI
 * rather than skipping loudly inside it. The machine-tier coverage CI DOES run
 * is suite 25, which drives `backup snapshot --dry-run` on the fleet alone.
 *
 * Run it locally with the dedicated config, NOT the base one:
 *   ./run.sh account dev                       # gateway + portal
 *   BACKUP_STORAGE_SUITE=1 REDIACC_ACCOUNT_SERVER=http://<host>:<port> \
 *     E2E_ACCOUNT_API_TOKEN=<token with backup:read> VM_WORKERS="11 12" \
 *     npx playwright test --config playwright.backup-storage.config.ts
 *
 * The base config's globalSetup resets the VMs and then runs `renet datastore
 * init --force` on every worker, which DESTROYS every repository on the fleet —
 * including ones other sessions are using. This suite provisions everything it
 * needs itself, so its config drops that setup. See the config file's header.
 */

const stamp = Date.now();

/** Own config namespace: suites 23/24 must not see these mutations. */
const CFG = 'e2e-backup';

/**
 * How many EXTRA cells one small filesystem write may dirty.
 *
 * Measured on this fleet 2026-08-15: a single 4 KiB `dd` into a 1 GiB
 * ext4-in-LUKS repo moved 5 cells of 4 MiB — the data block plus the journal
 * and the group metadata, which sit at fixed offsets far from it. Eight is that
 * measurement with headroom, and it is still a BOUND: the seed of the same repo
 * is 19 cells, so a full re-upload dressed up as an incremental fails it.
 */
const FS_METADATA_CELLS = 8;

const accountVerdict: PrerequisiteVerdict = resolvePrerequisites({
  label: 'backup control plane (ACCOUNT tier)',
  declareVar: 'E2E_EXPECT_NO_ACCOUNT_SERVER',
  prerequisites: accountPrereqs,
});

const restoreVerb = chunkVerbs().restore;
const restoreVerbPresent = restoreVerb.length > 0 && verbIsRegistered(localHelp, restoreVerb);

const engineVerdict: PrerequisiteVerdict = resolvePrerequisites({
  label: 'chunk-store upload engine (ENGINE tier)',
  declareVar: 'E2E_EXPECT_NO_CHUNK_ENGINE',
  prerequisites: [
    ...accountPrereqs,
    {
      name: 'VM_WORKERS (two worker VMs)',
      satisfied: workers.length >= 2,
      how: 'bring the fleet up with two workers: `VM_WORKERS="11 12" ./rdc.sh --config dev ops up`',
    },
    {
      name: `the local renet registers \`${chunkVerbs().run}\``,
      satisfied: engineVerbPresent,
      how:
        'build renet (`cd private/renet && ./build.sh dev`) so the harness has a binary that ' +
        'registers the chunk-store run verb, or point E2E_CHUNK_BACKUP_VERB at its real argv if ' +
        'it was renamed. Check by hand: `private/renet/bin/renet backup --help`',
    },
  ],
});

/**
 * The restore tier is SEPARATE, and it is separate on purpose.
 *
 * Seed, incremental, deep verify and the quota refusal became runnable the day
 * `renet backup snapshot` landed. Restore lagged it by hours, arriving as its
 * own verb rather than as `backup pull --at`: that flag still refuses by name
 * and points here, because `backup pull` is TierRepoLicenseFull and restore is
 * TierNone — gating disaster recovery behind a licence tier would let an
 * expired subscription lock a customer out of their own backed-up data.
 *
 * The separation stays even though both tiers are now runnable. Byte-identical
 * cross-machine restore is the most load-bearing claim in this program, so it
 * gets its own gate rather than riding a tier that is otherwise green — a
 * mostly-green tier would imply the restore was proven.
 */
const restoreVerdict: PrerequisiteVerdict = resolvePrerequisites({
  label: 'byte-identical restore (RESTORE tier)',
  declareVar: 'E2E_EXPECT_NO_CHUNK_RESTORE',
  prerequisites: [
    ...accountPrereqs,
    {
      name: 'VM_WORKERS (two worker VMs)',
      satisfied: workers.length >= 2,
      how: 'bring the fleet up with two workers: `VM_WORKERS="11 12" ./rdc.sh --config dev ops up`',
    },
    {
      name: 'E2E_CHUNK_RESTORE_VERB (the download path, which renet now has)',
      satisfied: restoreVerbPresent,
      how:
        'the chunk-store DOWNLOAD engine has landed (`renet backup restore`, pkg/chunkstore/' +
        'download.go + restore.go), so this defaults to "backup restore" and needs no export. ' +
        'Unsatisfied here means the DEPLOYED binary predates it. Rebuild and redeploy renet. ' +
        'Check: `private/renet/bin/renet backup --help`',
    },
  ],
});

/** POST a test-mode seam on the account server (dev/TEST_MODE only). */

// --------------------------------------------------------------------------- ACCOUNT tier — usage arithmetic, the manifest index, and the quota surface ---------------------------------------------------------------------------

test.describe
  .serial('rdc backup control plane @cli @backup', () => {
    if (accountVerdict.kind === 'undeclared') {
      test('ACCOUNT tier prerequisites are missing and undeclared', () => {
        expect(() => announcePrerequisites(accountVerdict)).not.toThrow();
      });
    } else {
      const gate = announcePrerequisites(accountVerdict);
      test.skip(gate.skip, gate.reason);
      test.setTimeout(300_000);

      let cli: CliRunner;
      let subscriptionId = '';
      let quotaBytes = 0;

      /**
       * `-o json` wraps every payload in the standard CLI envelope
       * ({ success, command, data, ... } — output.ts formatJson), so the usage
       * row lives under `.data`. Reading it from the top level (which this
       * suite did) yields `undefined` for every field, and the first assertion
       * to notice is `subscriptionId` — reported as an empty usage row rather
       * than as a shape mistake.
       */
      const readUsage = async (): Promise<BackupUsage> => {
        const { result, json } = await cli.runJson<CliEnvelope<BackupUsage>>(['backup', 'usage']);
        expect(result.code, `backup usage: ${failureText(result, 600)}`).toBe(0);
        expect(
          json?.data,
          `backup usage printed no JSON payload:\n${result.stdout.slice(0, 400)}`
        ).toBeDefined();
        return json!.data as BackupUsage;
      };

      test.beforeAll(async () => {
        cli = await loginCli(CFG);
      });

      /** The planted lineage row, zeroed in afterAll so it leaves no residue. */
      const plantedLineage = `aaaaaaaa-0000-4000-8000-${String(stamp).slice(-12)}`;

      test.afterAll(async () => {
        // Retire the planted lineage FIRST, then recompute the aggregate from what is left — the other order would fold the planted bytes back in.
        await seam('seed-backup-ledger', {
          subscriptionId,
          storedBytes: 0,
          chunkCount: 0,
          overLimit: false,
          lineages: [
            {
              lineageGuid: plantedLineage,
              storedBytes: 0,
              chunkCount: 0,
              logicalBytes: 0,
            },
          ],
        }).catch(() => undefined);
        await restoreLedger(cli, subscriptionId);
      });

      test('1. `backup usage` returns a row that adds up', async () => {
        const usage = await readUsage();
        subscriptionId = usage.subscriptionId;
        quotaBytes = usage.quotaBytes;
        expect(subscriptionId, 'usage carried no subscription id').not.toBe('');
        // The quota is the only lever in this feature; a row that does not add up is a row somebody is billed against.
        expect(usageViolations(usage), 'the usage row is internally inconsistent').toEqual([]);
        expect(quotaBytes, 'every subscription has a quota, the free one included').toBeGreaterThan(
          0
        );
      });

      test('2. planted usage above the quota surfaces as OVER LIMIT', async () => {
        // The ledger seam plants bytes without uploading any: the quota surface is what is under test, not the uploader.
        //
        // The aggregate has to be planted ON TOP of the lineage rows this subscription already holds, not instead of them. The seam overwrites the aggregate row but leaves per-lineage rows alone, so an aggregate of exactly `over` on an account that has ever uploaded anything makes the parts exceed the whole — `usageViolations` reports it, correctly, as a ledger that disagrees with
        // itself, and the test fails on its own seeding rather than on the surface it is testing.
        const baseline = await readUsage();
        const others = baseline.lineages.filter((l) => l.lineageGuid !== plantedLineage);
        const otherBytes = others.reduce((sum, l) => sum + l.storedBytes, 0);
        const otherChunks = others.reduce((sum, l) => sum + l.chunkCount, 0);
        // The quota compares USED bytes, which leave out the waiting bytes retention already released and carry the adjustment, so a stored figure of quota + 4096 is only over the limit on a server whose waiting bytes are zero. A rerun against one account server is not that server (test K3's retention sweep leaves waiting bytes behind), so the planted stored figure adds them back.
        const over = quotaBytes + 4096 + baseline.waitingBytes - baseline.usageAdjustment;
        const plantedBytes = over - otherBytes;
        expect(plantedBytes, 'the account already exceeds its quota for real').toBeGreaterThan(0);

        const seeded = await seam('seed-backup-ledger', {
          subscriptionId,
          storedBytes: over,
          chunkCount: otherChunks + 7,
          overLimit: true,
          lineages: [
            {
              lineageGuid: plantedLineage,
              storedBytes: plantedBytes,
              chunkCount: 7,
              logicalBytes: plantedBytes * 2,
            },
          ],
        });
        expect(seeded.status, 'the seed-backup-ledger seam is not mounted').toBe(200);

        const usage = await readUsage();
        expect(usage.storedBytes, 'the seeded bytes did not reach the ledger').toBe(over);
        expect(usage.overLimit, 'usage over the quota did not report OVER LIMIT').toBe(true);
        expect(usageViolations(usage), 'the over-limit row is inconsistent').toEqual([]);

        // The human surface says it too, not only the JSON. `-o table` is REQUIRED, not decoration: with --output left at its default the CLI auto-selects json for a non-TTY stdout (cli.ts resolveOutputFormat), and a spawned CLI never has one — so the bare call this used to make could only ever return json, and the assertion could only ever fail.
        const table = await cli.run(['-o', 'table', 'backup', 'usage']);
        expect(table.code).toBe(0);
        expect(bothChannels(table)).toContain('OVER LIMIT');
      });

      test('3. control: seeding back under the quota clears it', async () => {
        // Without this, a client that hard-coded overLimit (or a server that never clears the flag) would pass test 2.
        const under = Math.max(0, Math.floor(quotaBytes / 4));
        const seeded = await seam('seed-backup-ledger', {
          subscriptionId,
          storedBytes: under,
          chunkCount: 2,
          overLimit: false,
          // Retire the row test 2 planted, or the parts still exceed the whole.
          lineages: [
            {
              lineageGuid: plantedLineage,
              storedBytes: 0,
              chunkCount: 0,
              logicalBytes: 0,
            },
          ],
        });
        expect(seeded.status).toBe(200);

        const usage = await readUsage();
        expect(usage.storedBytes).toBe(under);
        expect(usage.overLimit, 'the over-limit flag never clears').toBe(false);
        expect(usageViolations(usage), 'the cleared row is inconsistent').toEqual([]);
        const table = await cli.run(['-o', 'table', 'backup', 'usage']);
        expect(bothChannels(table)).not.toContain('OVER LIMIT');
      });

      test('4. `backup manifests` returns a well-formed index', async () => {
        const { result, json } = await cli.runJson<CliEnvelope<{ manifests: BackupManifest[] }>>([
          'backup',
          'manifests',
        ]);
        expect(result.code, `backup manifests: ${failureText(result, 600)}`).toBe(0);
        expect(json?.data?.manifests, 'no manifests array in the response').toBeDefined();
        // The index is ACCOUNT-wide, so it interleaves lineages and only the per-lineage slices are chains. Checking the mixed list would fail on any account holding two repos — which is every real one.
        const byLineage = new Map<string, BackupManifest[]>();
        for (const m of json?.data?.manifests ?? []) {
          byLineage.set(m.lineageGuid, [...(byLineage.get(m.lineageGuid) ?? []), m]);
        }
        for (const [lineageGuid, chain] of byLineage) {
          // Empty is a legitimate answer; a malformed chain is not.
          expect(
            manifestChainViolations(chain),
            `lineage ${lineageGuid} is not a valid chain`
          ).toEqual([]);
        }
      });

      test('5. the usage route is authenticated, not merely undocumented', async () => {
        const res = await fetch(`${ACCOUNT_SERVER}/account/api/v1/backups/usage`, {
          headers: { Authorization: 'Bearer not-a-real-token' },
        });
        expect(res.status, 'a garbage bearer read the subscription usage').toBeGreaterThanOrEqual(
          400
        );
        expect(res.status).toBeLessThan(500);
      });
    }
  });

// --------------------------------------------------------------------------- ENGINE tier — seed, incremental, verify, restore, quota refusal ---------------------------------------------------------------------------

test.describe
  .serial('chunk-store upload engine @cli @backup @engine', () => {
    if (engineVerdict.kind === 'undeclared') {
      test('ENGINE tier prerequisites are missing and undeclared', () => {
        expect(() => announcePrerequisites(engineVerdict)).not.toThrow();
      });
    } else {
      const gate = announcePrerequisites(engineVerdict);
      if (gate.skip) {
        // The declared-skip banner prints the OPERATOR's reason and the unmet prerequisite names; this adds the standing next step, so a reader does not have to rediscover what the tier wants.
        process.stderr.write(
          [
            '',
            `  The run verb exists (\`renet ${chunkVerbs().run}\`). What this tier still needs is`,
            '  an account server and a two-worker fleet, because seed and incremental',
            '  uploads move real bytes through a real control plane:',
            '',
            '    ./run.sh account dev     # note the gateway port it prints',
            '    BACKUP_STORAGE_SUITE=1 REDIACC_ACCOUNT_SERVER=http://127.0.0.1:<port> \\',
            '      E2E_ACCOUNT_API_TOKEN=<token with backup:read> VM_WORKERS="11 12" \\',
            '      npx playwright test tests/26-backup-storage-cli.test.ts',
            '',
            '  Test 0 re-verifies the verb ON THE MACHINE before anything else runs.',
            '',
          ].join('\n')
        );
      }
      test.skip(gate.skip, gate.reason);
      test.setTimeout(1_800_000);

      const verbs = chunkVerbs();
      const REPO_NAME = `e2ebk-engine-${String(stamp).slice(-8)}`;
      // A write at a known offset in a known cell: the incremental's upload volume is then a BOUND, not a vibe. It is a bound on the FILESYSTEM's write, so FS_METADATA_CELLS widens it by the measured metadata cost.
      const WRITE_OFFSET = 8 * 1024 * 1024;
      const WRITE_LENGTH = 4096;

      let cli: CliRunner;
      let w1: RenetFunctionsTestRunner;
      let repo: ProvisionedRepo;
      let lineage = '';
      let seedManifest: BackupManifest | undefined;
      let subscriptionId = '';

      const manifests = async (): Promise<BackupManifest[]> => {
        const { result, json } = await cli.runJson<CliEnvelope<{ manifests: BackupManifest[] }>>([
          'backup',
          'manifests',
        ]);
        expect(result.code, `backup manifests: ${failureText(result, 600)}`).toBe(0);
        return (json?.data?.manifests ?? []).filter((m) => !lineage || m.lineageGuid === lineage);
      };

      /**
       * Run the chunk-store engine on worker 1 for this repo.
       *
       * Flags verified against the built binary, not guessed: `--repo` is a
       * repeatable GUID filter and `--datastore` is the datastore root
       * (`renet backup snapshot --help`).
       */
      const runEngine = async (runner: RenetFunctionsTestRunner) =>
        runner.executeViaBridge(
          `sudo renet ${verbs.run} --repo "${repo.guid}" --datastore "${DS}"`
        );

      /** Mount, write through the filesystem, unmount. */
      const churn = async (fileName: string, dd: string): Promise<void> => {
        const mounted = await w1.repositoryMount(repo.guid, repo.credential, DS, repo.networkId);
        expect(
          mounted.code,
          `mounting ${repo.guid}: ${w1.getCombinedOutput(mounted).slice(-800)}`
        ).toBe(0);
        const write = await w1.executeViaBridge(
          `sudo dd if=/dev/urandom of="${DS}/mounts/${repo.guid}/${fileName}" ${dd} conv=notrunc status=none && sync`
        );
        expect(write.code, `planting the write: ${w1.getCombinedOutput(write)}`).toBe(0);
        const unmounted = await w1.repositoryUnmount(repo.guid, DS, repo.networkId);
        expect(
          unmounted.code,
          `unmounting ${repo.guid}: ${w1.getCombinedOutput(unmounted).slice(-800)}`
        ).toBe(0);
      };

      /** The verb's own records for this run, parsed from stdout alone. */
      const recordsOf = (result: { stdout: string }): SnapshotRecord[] =>
        result.stdout.split('\n').flatMap((line) => {
          const record = parseSnapshotRecord(line);
          return record ? [record] : [];
        });

      test.beforeAll(async () => {
        w1 = RenetFunctionsTestRunner.forWorker(1);
        cli = await loginCli(CFG);
        // This suite does not call resetWorkerState itself, so it depends on whichever suite ran before it (project order is fixed by playwright.config.ts, not by shard/grep order -- console worklist ea76a8c5) not having wiped the shared worker's datastore. Cheap when already ready; re-runs `renet setup` only after a wipe. ensureDatastore below is a DIFFERENT check (registers the named datastore pool with the CLI), not a substitute for this.
        await w1.ensureDatastoreReady(DS);
        await ensureDatastore(w1, M1);
        await registerMachines(cli);
        repo = await provisionRepo(cli, w1, REPO_NAME, M1);
        // A grand repo is its own lineage, and test 1 checks that claim against the verb's own record rather than leaving it an assumption.
        lineage = repo.guid;

        const usage = await cli.runJson<CliEnvelope<BackupUsage>>(['backup', 'usage']);
        subscriptionId = usage.json?.data?.subscriptionId ?? '';
      });

      test.afterAll(async () => {
        // Test 4 leaves the subscription OVER LIMIT, which refuses every upload on the account — the restore tier's own seed included.
        await restoreLedger(cli, subscriptionId);
        await teardownRepos({ cli, workers: [{ label: M1, runner: w1 }] });
      });

      test('0. the run verb is really registered ON THE MACHINE', async () => {
        // The tier's prerequisite probed the LOCAL binary; this probes the one the fleet actually runs. They differ whenever a deploy did not land, and without this the failure would surface as an unknown-command error in test 1 and be read as a broken upload.
        const help = await w1.executeViaBridge('renet backup --help 2>&1 || true');
        const text = w1.getCombinedOutput(help);
        expect(
          verbIsRegistered(text, verbs.run),
          `the fleet's renet does not register \`${verbs.run}\`. Its backup subcommands are:\n${text.slice(-1200)}`
        ).toBe(true);
      });

      test('1. the seed upload commits exactly one full manifest', async () => {
        const before = await manifests();
        const run = await runEngine(w1);
        expect(run.code, `seed run: ${w1.getCombinedOutput(run).slice(-800)}`).toBe(0);

        // The verb's own report first: it is what a scheduled run leaves in the journal and what an operator reads, and it must agree with the server's index rather than being checked instead of it.
        const records = recordsOf(run);
        expect(records.length, `no snapshot record on stdout:\n${run.stdout.slice(-800)}`).toBe(1);
        expect(snapshotRecordViolations(records[0])).toEqual([]);
        expect(records[0].status).toBe('stored');
        expect(records[0].chunksUploaded, 'the seed uploaded no chunks').toBeGreaterThan(0);
        expect(records[0].parentSnapshotId ?? '', 'a seed cannot have a parent').toBe('');
        // The lineage the rest of this tier FILTERS on, taken from the verb rather than assumed: the object keys namespace on the grand guid the license carries, and a grand repo being its own lineage is a property of `repo create`, not a law.
        expect(records[0].lineage, 'the snapshot recorded a different lineage').toBe(lineage);

        const after = await manifests();
        expect(after.length, 'the seed committed no manifest').toBe(before.length + 1);
        seedManifest = after[0];
        expect(
          seedManifest.snapshotId,
          'the committed manifest is not the snapshot the verb reported'
        ).toBe(records[0].snapshotId);
        expect(seedManifest.parentSnapshotId ?? null, 'the seed is not a full manifest').toBeNull();
        expect(seedManifest.addedBytes, 'the seed uploaded nothing').toBeGreaterThan(0);
        expect(seedManifest.addedChunkCount).toBeGreaterThan(0);
        expect(manifestChainViolations(after)).toEqual([]);
      });

      test('2. an incremental after a known write sends only the cells it touched', async () => {
        expect(seedManifest, 'test 1 did not produce a seed').toBeDefined();
        // A 4 KiB write inside one cell. Everything else in the FILE is untouched; ext4 still moves its own metadata, which is what FS_METADATA_CELLS below accounts for.
        await churn('churn.bin', `bs=${WRITE_LENGTH} count=1 seek=${WRITE_OFFSET / WRITE_LENGTH}`);

        const run = await runEngine(w1);
        expect(run.code, `incremental run: ${w1.getCombinedOutput(run).slice(-800)}`).toBe(0);

        const records = recordsOf(run);
        expect(records.length).toBe(1);
        expect(snapshotRecordViolations(records[0])).toEqual([]);
        // Cell-scoped at the RECORD level as well: the machine asked the server about a handful of hashes, not about the whole inventory.
        expect(records[0].chunksUploaded, 'the incremental uploaded nothing').toBeGreaterThan(0);
        expect(
          records[0].chunksUploaded,
          'the incremental re-uploaded the whole image'
        ).toBeLessThan(records[0].chunksAsked);
        expect(records[0].parentSnapshotId, 'the incremental is not a delta').toBe(
          seedManifest!.snapshotId
        );

        const after = await manifests();
        const incremental = after[0];
        expect(incremental.snapshotId).not.toBe(seedManifest!.snapshotId);
        // The whole economic claim of the design, as a bound rather than a comparison: a full re-upload passes "smaller than the seed" whenever the seed was bigger, and fails this.
        expect(
          incrementalViolations({
            seed: seedManifest!,
            incremental,
            writeOffset: WRITE_OFFSET,
            writeLength: WRITE_LENGTH,
            filesystemMetadataCells: FS_METADATA_CELLS,
          }),
          'the incremental is not cell-scoped'
        ).toEqual([]);
        expect(manifestChainViolations(after)).toEqual([]);
      });

      test('3. `rdc backup verify --deep` re-hashes every cell and finds no drift', async () => {
        // A repo REF, not a guid: `backup verify <repo-ref>` takes name[:tag] [@machine] and resolves the guid itself.
        const result = await cli.run(['backup', 'verify', REPO_NAME, '--deep']);
        expect(result.code, `backup verify --deep: ${failureText(result, 800)}`).toBe(0);
        expect(bothChannels(result)).toContain('verified');
      });

      test('4. an upload over quota is refused BEFORE any bytes move', async () => {
        // Quota is enforced at grant-mint time by design: the refusal must arrive before I/O is spent, and it must name the quota rather than failing as a generic 4xx somewhere deep in the uploader.
        const usage = await cli.runJson<CliEnvelope<BackupUsage>>(['backup', 'usage']);
        expect(subscriptionId).not.toBe('');
        const res = await seam('seed-backup-ledger', {
          subscriptionId,
          // Stored plus what used bytes leave out (waiting bytes) minus the adjustment they carry: one byte past the quota in USED terms on any server, not only a fresh one.
          storedBytes:
            (usage.json?.data?.quotaBytes ?? 0) +
            1 +
            (usage.json?.data?.waitingBytes ?? 0) -
            (usage.json?.data?.usageAdjustment ?? 0),
          chunkCount: usage.json?.data?.chunkCount ?? 1,
          overLimit: true,
        });
        expect(res.status).toBe(200);

        // Churn something so the run has work to do; without it a refusal and a no-op look the same.
        await churn('churn2.bin', 'bs=1M count=4');

        const before = (await manifests()).length;
        const run = await runEngine(w1);

        // Exit 16 specifically, not merely non-zero: the verb reserves it for a quota refusal because the operator action is different (prune or upgrade, not debug), and a code nobody asserts degrades to noise.
        expect(
          run.code,
          `expected the quota exit code 16, got ${run.code}:\n${w1.getCombinedOutput(run).slice(-800)}`
        ).toBe(16);

        const records = recordsOf(run);
        expect(records.length).toBe(1);
        expect(records[0].status, 'an over-quota run must say so in its record').toBe(
          'quota-refused'
        );
        expect(snapshotRecordViolations(records[0])).toEqual([]);
        // Refused BEFORE any I/O: quota is enforced at grant-mint time, so a refusal that had already moved bytes would mean the enforcement point moved.
        expect(records[0].bytesUploaded, 'bytes moved despite the quota refusal').toBe(0);
        expect(records[0].grantsMinted, 'a grant was minted despite the quota refusal').toBe(0);
        expect((await manifests()).length, 'the refused run still committed a manifest').toBe(
          before
        );

        // Hand the account back before the next test, which needs to upload.
        await restoreLedger(cli, subscriptionId);
      });

      test('5. a second run of an UNCHANGED repository still succeeds', async () => {
        // The single most common run there is: the hourly backup of a repo nobody wrote to. `renet backup snapshot --help` promises it — "Unchanged repositories still emit a record, with chunksUploaded 0" — and pkg/chunkstore/uploader.go:142-160 has a branch specifically for it, whose comment says getting it wrong "breaks the single most common run there is".
        //
        // Nothing above covers it: every other run in this tier has work to do, so the branch is only ever taken in steady state. This test is last in the block on purpose — it is the one most likely to be red, and a serial block stops at its first failure.
        const withWork = await runEngine(w1);
        expect(
          withWork.code,
          `the run that clears the pending churn: ${w1.getCombinedOutput(withWork).slice(-800)}`
        ).toBe(0);

        const unchanged = await runEngine(w1);
        const records = recordsOf(unchanged);
        expect(records.length).toBe(1);
        expect(
          records[0].status,
          `an unchanged repository must still store a snapshot, not fail: ${records[0].reason ?? ''}`
        ).toBe('stored');
        expect(records[0].chunksUploaded, 'an unchanged repo uploaded chunks').toBe(0);
        expect(records[0].bytesUploaded, 'an unchanged repo moved bytes').toBe(0);
        expect(snapshotRecordViolations(records[0])).toEqual([]);
        expect(
          unchanged.code,
          `an unchanged repository's snapshot exited ${unchanged.code}: ${w1
            .getCombinedOutput(unchanged)
            .slice(-800)}`
        ).toBe(0);
      });
    }
  });

// --------------------------------------------------------------------------- RESTORE tier — the claim the whole feature rests on ---------------------------------------------------------------------------

test.describe
  .serial('byte-identical restore @cli @backup @restore', () => {
    if (restoreVerdict.kind === 'undeclared') {
      test('RESTORE tier prerequisites are missing and undeclared', () => {
        expect(() => announcePrerequisites(restoreVerdict)).not.toThrow();
      });
    } else {
      const gate = announcePrerequisites(restoreVerdict);
      if (gate.skip) {
        process.stderr.write(
          [
            '',
            '  The download path EXISTS (`renet backup restore`, pkg/chunkstore/',
            '  download.go + restore.go, landed 2026-08-14). Unsatisfied here means',
            '  the binary this harness resolves predates it, or the account server /',
            '  fleet prerequisites are missing:',
            '',
            '    ./run.sh account dev     # note the gateway URL it prints',
            '    BACKUP_STORAGE_SUITE=1 REDIACC_ACCOUNT_SERVER=http://<host>:<port> \\',
            '      E2E_ACCOUNT_API_TOKEN=<token with backup:read> VM_WORKERS="11 12" \\',
            '      npx playwright test --config playwright.backup-storage.config.ts',
            '',
            '  Test 1 re-verifies the verb ON THE MACHINE before the restore runs.',
            '',
          ].join('\n')
        );
      }
      test.skip(gate.skip, gate.reason);
      test.setTimeout(1_800_000);

      const verbs = chunkVerbs();
      const REPO_NAME = `e2ebk-restore-${String(stamp).slice(-8)}`;
      const RESTORED_NAME = `${REPO_NAME}-back`;

      let cli: CliRunner;
      let w1: RenetFunctionsTestRunner;
      let w2: RenetFunctionsTestRunner;
      let repo: ProvisionedRepo;

      const imageSha = async (runner: RenetFunctionsTestRunner, guid: string): Promise<string> => {
        const r = await runner.executeViaBridge(
          `sudo sha256sum "${DS}/repositories/${guid}" | cut -d' ' -f1`
        );
        return (/[0-9a-f]{64}/.exec(runner.getCombinedOutput(r)) ?? [''])[0];
      };

      test.beforeAll(async () => {
        w1 = RenetFunctionsTestRunner.forWorker(1);
        w2 = RenetFunctionsTestRunner.forWorker(2);
        cli = await loginCli(CFG);
        // This suite does not call resetWorkerState itself, so it depends on whichever suite ran before it (project order is fixed by playwright.config.ts, not by shard/grep order -- console worklist ea76a8c5) not having wiped either shared worker's datastore. Cheap when already ready; re-runs `renet setup` only after a wipe.
        await w1.ensureDatastoreReady(DS);
        await w2.ensureDatastoreReady(DS);
        // BOTH workers: the restore lands on w2, and a w2 with no datastore has nowhere to assemble the image. This tier used to init only w1 and then restore onto w2.
        await ensureDatastore(w1, M1);
        await ensureDatastore(w2, M2);
        await registerMachines(cli);
        repo = await provisionRepo(cli, w1, REPO_NAME, M1);

        // A seed to restore FROM. If this fails the restore assertion below would pass vacuously against an empty lineage.
        const seed = await w1.executeViaBridge(
          `sudo renet ${verbs.run} --repo "${repo.guid}" --datastore "${DS}"`
        );
        expect(
          seed.code,
          `seeding for the restore: ${w1.getCombinedOutput(seed).slice(-800)}`
        ).toBe(0);
      });

      test.afterAll(async () => {
        await teardownRepos({
          cli,
          workers: [
            { label: M1, runner: w1 },
            { label: M2, runner: w2 },
          ],
        });
      });

      test('1. the restore verb is really registered on the machine', async () => {
        const help = await w2.executeViaBridge('renet backup --help 2>&1 || true');
        const text = w2.getCombinedOutput(help);
        expect(
          verbIsRegistered(text, verbs.restore),
          `the fleet's renet does not register \`${verbs.restore}\`:\n${text.slice(-1200)}`
        ).toBe(true);
      });

      test('2. a restore onto a second machine is BYTE-IDENTICAL to the source', async () => {
        const sourceSha = await imageSha(w1, repo.guid);
        expect(sourceSha, 'could not hash the source image').toMatch(/^[0-9a-f]{64}$/);

        const { json } = await cli.runJson<CliEnvelope<{ manifests: BackupManifest[] }>>([
          'backup',
          'manifests',
        ]);
        const latest = (json?.data?.manifests ?? []).filter((m) => m.lineageGuid === repo.guid)[0];
        expect(latest, 'no committed manifest to restore from').toBeDefined();

        // Driven through the CLI rather than through `renet backup restore` on the machine, for a reason the raw call hides: restore resolves a repository license as its credential AND its address book (backup_restore.go resolveRestoreLicense), and when the target guid has none it falls back to ANY license installed on that machine. On a shared fleet the raw call therefore
        // succeeds by borrowing a license some other suite left behind, and passes for a reason the test never states. `rdc backup restore` issues the target's own license first, which is also the path a user actually has.
        //
        // A restore mints a NEW repository identity (plan box E1): the image lands under a fresh GUID, so the two hashes below address two different file names, one on each machine, and the source's GUID is not reused.
        const restore = await cli.run([
          'backup',
          'restore',
          `${REPO_NAME}@${M1}`,
          '--as',
          RESTORED_NAME,
          '-m',
          M2,
          '--at',
          latest.snapshotId,
        ]);
        expect(restore.code, `backup restore: ${failureText(restore, 1200)}`).toBe(0);

        const restored = repoIdentity(cli, RESTORED_NAME);
        expect(
          newGuidViolations(repo.guid, restored.guid, guidsBesides(cli, restored.guid)),
          'the restore did not mint a new identity'
        ).toEqual([]);

        // Not "the restore exited 0", not "the mount has the file": the ciphertext image on the second machine is the same bytes as the first. Everything else in this program is bookkeeping around this one equality.
        expect(
          await imageSha(w2, restored.guid),
          'the restored image is not byte-identical to the source'
        ).toBe(sourceSha);
        expect(
          await imageSha(w2, repo.guid),
          'the restore wrote an image under the SOURCE guid on the target machine'
        ).toBe('');
      });
    }
  });

// --------------------------------------------------------------------------- SCENARIO tier — kill and resume, forks, streams, cold, schedule, corruption, seeding ---------------------------------------------------------------------------

/**
 * Cases that exercise the chunk store across more than one verb (plan boxes K2 to K7, K11, K11a, L5).
 * They share the RESTORE tier's prerequisites and its declared-skip variable: every case here needs
 * a restore, two workers and an account server, and a tier that gated on anything weaker could go
 * green without having restored. K9 (key rotation) is a renet btrfs/LUKS tier test, not a case here.
 * What only a live run can show is named on each case.
 */
test.describe
  .serial('chunk-store scenarios @cli @backup @scenario', () => {
    if (restoreVerdict.kind === 'undeclared') {
      test('SCENARIO tier prerequisites are missing and undeclared', () => {
        expect(() => announcePrerequisites(restoreVerdict)).not.toThrow();
      });
    } else {
      const gate = announcePrerequisites(restoreVerdict);
      test.skip(gate.skip, gate.reason);
      test.setTimeout(1_800_000);

      const verbs = chunkVerbs();
      const tag = String(stamp).slice(-8);
      const REPO_NAME = `e2ebk-scn-${tag}`;
      const SAME_NAME = `${REPO_NAME}-same`;
      const FORK_TAG = 'fk';
      const FORK_BACK = `${REPO_NAME}-forkback`;
      const COLD_NAME = `e2ebk-cold-${tag}`;
      const COLD_BACK = `${COLD_NAME}-back`;
      const CORRUPT_NAME = `e2ebk-corrupt-${tag}`;
      const CORRUPT_BACK = `${CORRUPT_NAME}-back`;
      const STRATEGY = `e2e-k7-${tag}`;
      /** The server keeps this many newest manifests of every stream whatever the policy (plan box E2). */
      const STREAM_FLOOR = 3;
      const SNAPSHOTS_PER_STREAM = STREAM_FLOOR + 1;
      const CELL_WRITE = 'bs=4096 count=1 seek=2048';

      let cli: CliRunner;
      let w1: RenetFunctionsTestRunner;
      let w2: RenetFunctionsTestRunner;
      let repo: ProvisionedRepo;
      let seedSnapshotId = '';
      let seedSha = '';
      let forkIdentity: ProvisionedRepo | undefined;
      let forkSnapshotId = '';
      let forkBack: ProvisionedRepo | undefined;
      const cleanup: (() => Promise<unknown>)[] = [];
      /** GUIDs created by raw verbs on a worker, which the CLI config never holds. */
      const rawGuids: string[] = [];

      const imageSha = async (runner: RenetFunctionsTestRunner, guid: string): Promise<string> => {
        const r = await runner.executeViaBridge(
          `sudo sha256sum "${DS}/repositories/${guid}" 2>/dev/null | cut -d' ' -f1`
        );
        return (/[0-9a-f]{64}/.exec(r.stdout) ?? [''])[0];
      };

      const recordsOf = (result: { stdout: string }): SnapshotRecord[] =>
        result.stdout.split('\n').flatMap((line) => {
          const record = parseSnapshotRecord(line);
          return record ? [record] : [];
        });

      /** One engine run for `guid` on `runner`; returns the single stored record. */
      const snapshotOf = async (
        runner: RenetFunctionsTestRunner,
        guid: string
      ): Promise<SnapshotRecord & { snapshotId: string }> => {
        const run = await runner.executeViaBridge(
          `sudo renet ${verbs.run} --repo "${guid}" --datastore "${DS}"`
        );
        expect(run.code, `snapshot of ${guid}: ${runner.getCombinedOutput(run).slice(-800)}`).toBe(
          0
        );
        const records = recordsOf(run);
        expect(records.length, `no snapshot record on stdout:\n${run.stdout.slice(-600)}`).toBe(1);
        expect(records[0].status).toBe('stored');
        const snapshotId = records[0].snapshotId ?? '';
        expect(snapshotId, 'the snapshot record names no snapshot id').not.toBe('');
        return { ...records[0], snapshotId };
      };

      /** Mount, write through the filesystem, unmount. */
      const churnOn = async (
        runner: RenetFunctionsTestRunner,
        target: ProvisionedRepo,
        fileName: string
      ): Promise<void> => {
        const mounted = await runner.repositoryMount(
          target.guid,
          target.credential,
          DS,
          target.networkId
        );
        expect(
          mounted.code,
          `mounting ${target.guid}: ${runner.getCombinedOutput(mounted).slice(-600)}`
        ).toBe(0);
        const write = await runner.executeViaBridge(
          `sudo dd if=/dev/urandom of="${DS}/mounts/${target.guid}/${fileName}" ${CELL_WRITE} conv=notrunc status=none && sync`
        );
        expect(write.code, `write into ${target.guid}: ${runner.getCombinedOutput(write)}`).toBe(0);
        const unmounted = await runner.repositoryUnmount(target.guid, DS, target.networkId);
        expect(
          unmounted.code,
          `unmounting ${target.guid}: ${runner.getCombinedOutput(unmounted).slice(-600)}`
        ).toBe(0);
      };

      const manifestsOf = async (lineage: string): Promise<BackupManifest[]> => {
        const { result, json } = await cli.runJson<CliEnvelope<{ manifests: BackupManifest[] }>>([
          'backup',
          'manifests',
        ]);
        expect(result.code, `backup manifests: ${failureText(result, 600)}`).toBe(0);
        return (json?.data?.manifests ?? []).filter((m) => m.lineageGuid === lineage);
      };

      /**
       * File a licence for `guid` on `runner` that names the lineage of the suite's repository.
       * A raw verb takes the lineage from the licence it finds on the machine. `rdc backup restore` leaves none of the
       * source's there: the restored app has a licence, and so a lineage, of its own.
       */
      const licenseInLineage = async (
        runner: RenetFunctionsTestRunner,
        guid: string
      ): Promise<void> => {
        const licence = await installRepoLicence(runner.executeViaBridge.bind(runner), {
          repositoryGuid: guid,
          kind: 'fork',
          grandGuid: repo.guid,
          datastorePath: DS,
        });
        expect(licence.code, `licence of ${guid}: ${failureText(licence, 600)}`).toBe(0);
      };

      const cliRestore = (source: string, as: string, machine: string, at: string) =>
        cli.run(['backup', 'restore', source, '--as', as, '-m', machine, '--at', at]);

      test.beforeAll(async () => {
        w1 = RenetFunctionsTestRunner.forWorker(1);
        w2 = RenetFunctionsTestRunner.forWorker(2);
        cli = await loginCli(CFG);
        await w1.ensureDatastoreReady(DS);
        await w2.ensureDatastoreReady(DS);
        await ensureDatastore(w1, M1);
        await ensureDatastore(w2, M2);
        await registerMachines(cli);
        repo = await provisionRepo(cli, w1, REPO_NAME, M1);
        seedSnapshotId = (await snapshotOf(w1, repo.guid)).snapshotId;
        seedSha = await imageSha(w1, repo.guid);
        expect(seedSha, 'could not hash the seeded source image').toMatch(/^[0-9a-f]{64}$/);
      });

      test.afterAll(async () => {
        const failures: string[] = [];
        for (const step of cleanup.reverse()) {
          await step().catch((error: unknown) => {
            failures.push(
              `cleanup step: ${error instanceof Error ? error.message : String(error)}`
            );
          });
        }
        await seam('backup/maintenance', {}).catch((error: unknown) => {
          failures.push(`backup/maintenance seam: ${String(error)}`);
        });
        // By GUID on both workers, mounted ones included; throws with everything it could not remove.
        await teardownRepos({
          cli,
          workers: [
            { label: M1, runner: w1 },
            { label: M2, runner: w2 },
          ],
          extraGuids: rawGuids,
        }).catch((error: unknown) => {
          failures.push(error instanceof Error ? error.message : String(error));
        });
        expect(failures, 'suite teardown failed').toEqual([]);
      });

      test('K5. a same-machine restore leaves the source byte-identical', async () => {
        const restore = await cliRestore(`${REPO_NAME}@${M1}`, SAME_NAME, M1, seedSnapshotId);
        expect(restore.code, `same-machine restore: ${failureText(restore, 1200)}`).toBe(0);
        const restored = repoIdentity(cli, SAME_NAME);
        expect(
          newGuidViolations(repo.guid, restored.guid, guidsBesides(cli, restored.guid))
        ).toEqual([]);
        expect(
          await imageSha(w1, repo.guid),
          'the restore on the source machine changed the source image'
        ).toBe(seedSha);
        expect(
          await imageSha(w1, restored.guid),
          'the same-machine copy differs from the snapshot'
        ).toBe(seedSha);
      });

      test('K2. a restore killed mid-flight resumes and still lands byte-identical', async () => {
        // Raw verb on the machine: a CLI restore mints a fresh GUID per call and the staging file is keyed by the target GUID, so only a fixed target can resume.
        const target = randomUUID();
        rawGuids.push(target);
        cleanup.push(async () => {
          await w2.executeViaBridge(
            `sudo rm -f "${DS}/repositories/${target}" "${DS}/repositories/.restore-${target}"`
          );
        });
        await licenseInLineage(w2, target);
        // --no-seed: a copy of the lineage on this machine would finish the restore inside the kill window.
        const args = `--repo "${target}" --lineage "${repo.guid}" --at "${seedSnapshotId}" --datastore "${DS}" --no-seed`;
        // A 1 MiB/s cap on a single worker stretches a seed of tens of MiB well past the 8 s kill.
        const killed = await w2.executeViaBridge(
          `sudo timeout -s KILL 8 renet backup restore ${args} --parallelism 1 --bwlimit 1048576`
        );
        // No record: it did not finish, and renet's own checks did not refuse it. The staging file below says that it had begun.
        expect(
          restoreRecordsOf(killed.stdout),
          `the restore ended before it was killed (exit ${killed.code}); nothing to resume`
        ).toEqual([]);
        expect(await imageSha(w2, target), 'the killed restore already placed an image').toBe('');
        // renet makes this file after every check of the call, so a call that was refused leaves none.
        const staging = await w2.executeViaBridge(
          `sudo test -e "${DS}/repositories/.restore-${target}" && echo present || echo missing`
        );
        expect(
          staging.stdout.trim(),
          `the restore had not begun, so there was nothing to kill: ${failureText(killed, 600)}`
        ).toBe('present');

        const resumed = await w2.executeViaBridge(`sudo renet backup restore ${args}`);
        expect(resumed.code, `resumed restore: ${w2.getCombinedOutput(resumed).slice(-800)}`).toBe(
          0
        );
        const records = restoreRecordsOf(resumed.stdout);
        expect(records.length, `no restore record on stdout:\n${resumed.stdout.slice(-600)}`).toBe(
          1
        );
        expect(records[0].status).toBe('restored');
        expect(records[0].resumed, 'the second run did not resume the staging file').toBe(true);
        expect(await imageSha(w2, target), 'the resumed image is not byte-identical').toBe(seedSha);
      });

      test('K4. a fork restores on a second machine byte-identical to the fork', async () => {
        const fork = await cli.run(['repo', 'fork', `${REPO_NAME}@${M1}`, '--tag', FORK_TAG]);
        expect(fork.code, `repo fork: ${failureText(fork, 1000)}`).toBe(0);
        forkIdentity = repoIdentity(cli, REPO_NAME, FORK_TAG);
        expect(forkIdentity.guid, 'the fork reused the parent guid').not.toBe(repo.guid);
        await unmountRepo(w1, forkIdentity);

        await churnOn(w1, forkIdentity, 'fork-only.bin');
        const record = await snapshotOf(w1, forkIdentity.guid);
        forkSnapshotId = record.snapshotId;
        // Forks dedup against their parent: the fork's snapshot lands in the PARENT's lineage.
        expect(record.lineage, 'the fork snapshot is not in the parent lineage').toBe(repo.guid);
        const forkSha = await imageSha(w1, forkIdentity.guid);
        expect(forkSha).toMatch(/^[0-9a-f]{64}$/);
        expect(forkSha, 'the write did not diverge the fork from its parent').not.toBe(seedSha);

        const restore = await cliRestore(
          `${REPO_NAME}:${FORK_TAG}@${M1}`,
          FORK_BACK,
          M2,
          forkSnapshotId
        );
        expect(restore.code, `fork restore: ${failureText(restore, 4000)}`).toBe(0);
        forkBack = repoIdentity(cli, FORK_BACK);
        expect(await imageSha(w2, forkBack.guid), 'the restored fork is not byte-identical').toBe(
          forkSha
        );
      });

      test('K3. two machines and a fork share one lineage; a sweep keeps every stream floor', async () => {
        expect(
          forkIdentity && forkBack,
          'K4 produced no fork and no second-machine copy'
        ).toBeTruthy();
        await licenseInLineage(w2, forkBack!.guid);
        const streams: { runner: RenetFunctionsTestRunner; target: ProvisionedRepo }[] = [
          { runner: w1, target: repo },
          { runner: w1, target: forkIdentity! },
          // The restored fork is a third stream: another machine, same lineage.
          { runner: w2, target: forkBack! },
        ];
        for (const { runner, target } of streams) {
          for (let i = 0; i < SNAPSHOTS_PER_STREAM; i++) {
            await churnOn(runner, target, `k3-${i}.bin`);
            await snapshotOf(runner, target.guid);
          }
        }
        const before = await manifestsOf(repo.guid);
        expect(
          distinctStreams(before).length,
          'machines and the fork did not produce separate streams in one lineage'
        ).toBeGreaterThanOrEqual(3);

        // `backup retention set` deletes backups, so it waits for a person's passkey. This step is about what the sweep keeps.
        const usage = await cli.runJson<CliEnvelope<BackupUsage>>(['backup', 'usage']);
        expect(usage.result.code, `backup usage: ${usage.result.stderr}`).toBe(0);
        const lineage = {
          subscriptionId: usage.json?.data?.subscriptionId,
          lineageGuid: repo.guid,
        };
        cleanup.push(async () => seam('backup/retention-policy', lineage));
        const set = await seam('backup/retention-policy', { ...lineage, policy: { keepLast: 1 } });
        expect(set.status, `retention policy: ${await set.clone().text()}`).toBe(200);
        // A clock past the 7-day chunk grace, so the sweep is allowed to delete.
        const later = new Date(Date.now() + 8 * 24 * 3600 * 1000).toISOString();
        const swept = await seam('backup/maintenance', { now: later });
        expect(swept.status, 'the /test/backup/maintenance seam is not mounted').toBe(200);

        const after = await manifestsOf(repo.guid);
        expect(retentionSweepViolations(before, after, STREAM_FLOOR)).toEqual([]);
        expect
          .soft(after.length, 'the sweep deleted nothing, so no floor was exercised')
          .toBeLessThan(before.length);
        expect(manifestChainViolations(after)).toEqual([]);
      });

      test('K7. the service unit of a bound strategy runs and a manifest commits', async () => {
        const before = (await manifestsOf(repo.guid)).length;
        cleanup.push(async () => {
          await cli.run(['backup', 'strategy', 'unbind', STRATEGY, '-m', M1]);
          await cli.run(['backup', 'strategy', 'remove', STRATEGY]);
          await cli.run(['backup', 'schedule', '-m', M1]);
        });
        const set = await cli.run([
          'backup',
          'strategy',
          'set',
          STRATEGY,
          '--destination',
          'hosted',
          '--cron',
          '0 3 * * *',
          '--include',
          REPO_NAME,
        ]);
        expect(set.code, `strategy set: ${failureText(set, 600)}`).toBe(0);
        const bind = await cli.run(['backup', 'strategy', 'bind', STRATEGY, '-m', M1]);
        expect(bind.code, `strategy bind: ${failureText(bind, 600)}`).toBe(0);
        const schedule = await cli.run(['backup', 'schedule', '-m', M1]);
        expect(schedule.code, `backup schedule: ${failureText(schedule, 800)}`).toBe(0);

        // Give the run work to commit: an unchanged repo still stores a snapshot, but a write makes the new manifest unambiguous.
        await churnOn(w1, repo, 'k7.bin');
        const unit = scheduleServiceUnit(STRATEGY);
        const started = await w1.executeViaBridge(`sudo systemctl start ${unit}`, 900_000);
        const journal = await w1.executeViaBridge(`sudo journalctl -u ${unit} -n 40 --no-pager`);
        expect(
          started.code,
          `systemctl start ${unit}: ${w1.getCombinedOutput(started).slice(-400)}\n${journal.stdout.slice(-1500)}`
        ).toBe(0);
        expect(
          (await manifestsOf(repo.guid)).length,
          'the scheduled unit ran and committed no manifest'
        ).toBeGreaterThan(before);
      });

      test('K6. a cold backup restores with no gap and no torn write @landlock', async () => {
        await assertLandlockSelected(w1);
        const cold = await provisionRepo(cli, w1, COLD_NAME, M1);
        const container = `e2ebk-writer-${tag}`;
        const compose = [
          'services:',
          '  writer:',
          '    image: alpine:3.20',
          `    container_name: ${container}`,
          '    network_mode: host',
          '    volumes:',
          '      - ./data:/data',
          // Resumes from the last line, so a stop/start across the cold backup continues the sequence instead of restarting at 1.
          `    command: sh -c 'mkdir -p /data; i=$$(tail -n1 /data/counter.log 2>/dev/null); i=$$\{i:-0\}; while true; do i=$$((i+1)); echo $$i >> /data/counter.log; sleep 0.2; done'`,
          '',
        ].join('\n');
        const rediaccfile =
          'up() {\n    renet compose -- up -d\n}\n\ndown() {\n    renet compose -- down\n}\n';
        cleanup.push(async () => {
          await w1.repositoryDown(cold.guid, DS, cold.networkId);
          await w1.repositoryUnmount(cold.guid, DS, cold.networkId);
        });

        const mounted = await w1.repositoryMount(cold.guid, cold.credential, DS, cold.networkId);
        expect(
          mounted.code,
          `mounting ${cold.guid}: ${w1.getCombinedOutput(mounted).slice(-600)}`
        ).toBe(0);
        expect(
          (await w1.writeFileToRepository(cold.guid, 'docker-compose.yml', compose, DS)).code
        ).toBe(0);
        expect(
          (await w1.writeFileToRepository(cold.guid, 'Rediaccfile', rediaccfile, DS)).code
        ).toBe(0);
        const up = await w1.repositoryUp(cold.guid, DS, cold.networkId);
        expect(up.code, `repository up: ${w1.getCombinedOutput(up).slice(-800)}`).toBe(0);

        const logPath = `${DS}/mounts/${cold.guid}/data/counter.log`;
        const lastValue = async (runner: RenetFunctionsTestRunner, p: string): Promise<number> => {
          const r = await runner.executeViaBridge(`sudo tail -n1 "${p}" 2>/dev/null`);
          return Number.parseInt(r.stdout.trim(), 10) || 0;
        };
        let written = 0;
        for (let attempt = 0; attempt < 60 && written < 20; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          written = await lastValue(w1, logPath);
        }
        expect(
          written,
          'the writer container never produced 20 counter lines'
        ).toBeGreaterThanOrEqual(20);

        const backup = await cli.run(['backup', 'snapshot', `${COLD_NAME}@${M1}`, '--cold']);
        expect(backup.code, `cold backup: ${failureText(backup, 1200)}`).toBe(0);
        expect(
          await w1.isContainerRunning(container, cold.networkId),
          'the cold backup did not restart the writer'
        ).toBe(true);

        const committed = (await manifestsOf(cold.guid))[0];
        expect(committed, 'the cold backup committed no manifest').toBeDefined();
        const restore = await cliRestore(`${COLD_NAME}@${M1}`, COLD_BACK, M2, committed.snapshotId);
        expect(restore.code, `cold restore: ${failureText(restore, 1200)}`).toBe(0);
        const back = repoIdentity(cli, COLD_BACK);
        cleanup.push(async () => w2.repositoryUnmount(back.guid, DS, back.networkId));
        const remount = await w2.repositoryMount(back.guid, back.credential, DS, back.networkId);
        expect(
          remount.code,
          `mounting ${back.guid}: ${w2.getCombinedOutput(remount).slice(-600)}`
        ).toBe(0);
        const log = await w2.executeViaBridge(
          `sudo cat "${DS}/mounts/${back.guid}/data/counter.log"`
        );
        expect(log.code, 'the restored repository has no counter log').toBe(0);
        expect(counterLogViolations(log.stdout, written)).toEqual([]);
      });

      test('L5. a machine holding a copy of the lineage seeds its restore from it', async () => {
        expect(forkBack, 'K4 left no copy of the lineage on the second machine').toBeDefined();
        // w2 holds the restored fork (same lineage, by the licence of K3). One more change on the source, then a restore on w2 should reuse the copy's cells rather than download everything.
        await churnOn(w1, repo, 'l5.bin');
        const latest = await snapshotOf(w1, repo.guid);
        const target = randomUUID();
        rawGuids.push(target);
        cleanup.push(async () => {
          await w2.executeViaBridge(
            `sudo rm -f "${DS}/repositories/${target}" "${DS}/repositories/.restore-${target}"`
          );
        });
        await licenseInLineage(w2, target);
        const run = await w2.executeViaBridge(
          `sudo renet backup restore --repo "${target}" --lineage "${repo.guid}" --at "${latest.snapshotId}" --datastore "${DS}"`
        );
        expect(run.code, `seeded restore: ${w2.getCombinedOutput(run).slice(-800)}`).toBe(0);
        const records = restoreRecordsOf(run.stdout);
        expect(records.length, `no restore record on stdout:\n${run.stdout.slice(-600)}`).toBe(1);
        expect(seededRestoreViolations(records[0])).toEqual([]);
        expect(
          await imageSha(w2, target),
          'the seeded restore is not byte-identical to the source'
        ).toBe(await imageSha(w1, repo.guid));
      });

      test('K11/K11a. a corrupted stored chunk makes restore refuse', async () => {
        const access = storeAccessFromEnv();
        expect(
          access,
          'E2E_BACKUP_S3_KEY and E2E_BACKUP_S3_SECRET must name the dev plane store (see suite 27); corruption cannot be injected without them'
        ).toBeDefined();
        // A repo with exactly ONE snapshot: every chunk of its lineage belongs to that manifest, so whichever chunk the fixture flips is one the restore must read.
        const victim = await provisionRepo(cli, w1, CORRUPT_NAME, M1);
        const record = await snapshotOf(w1, victim.guid);
        const corrupted = corruptStoredChunk(access!, victim.guid);
        const corruptedHash = corrupted.key.slice(corrupted.key.lastIndexOf('/') + 1);
        const storeVerify = async () => {
          const { result, json } = await cli.runJson<CliEnvelope<StoreVerifyVerdict>>([
            'backup',
            'verify',
            CORRUPT_NAME,
            '--store',
          ]);
          expect(
            json?.data,
            `backup verify --store printed no JSON verdict:\n${result.stdout.slice(0, 400)}`
          ).toBeDefined();
          return { result, verdict: json!.data as StoreVerifyVerdict };
        };
        try {
          expect(corrupted.flipped, 'the fixture reported no byte flip').toMatch(
            /^[0-9a-f]{2} [0-9a-f]{2}$/
          );
          // A failed restore drops its registration (rollbackRestoreRegistration), so the config names no GUID for the target afterwards and "no image placed" is read off the machine: the set of images on the second machine is the same before and after.
          const imagesOnW2 = async () => {
            const listed = await w2.executeViaBridge(
              `sudo ls -A "${DS}/repositories" | grep -E '^[0-9a-f-]{36}$' | sort || true`
            );
            return listed.stdout.trim();
          };
          const imagesBefore = await imagesOnW2();
          const restore = await cliRestore(
            `${CORRUPT_NAME}@${M1}`,
            CORRUPT_BACK,
            M2,
            record.snapshotId
          );
          expect(restore.code, 'a restore from a corrupted chunk exited 0').not.toBe(0);
          expect(await imagesOnW2(), 'a corrupted chunk was assembled into a placed image').toBe(
            imagesBefore
          );
          // K11 "verify reports it": the server re-hashes the lineage's stored chunks and names the flipped one by its hash.
          const flipped = await storeVerify();
          expect(
            flipped.result.code,
            `backup verify --store exited 0 over a flipped chunk: ${failureText(flipped.result, 600)}`
          ).not.toBe(0);
          expect(flipped.verdict.corrupt).toContain(corruptedHash);
          expect(flipped.verdict.missing).toEqual([]);
        } finally {
          corrupted.restore();
        }
        // Control: with the original bytes back, the same store verify is clean, so the red above came from the flip.
        const repaired = await storeVerify();
        expect(
          repaired.result.code,
          `backup verify --store after repair: ${failureText(repaired.result, 600)}`
        ).toBe(0);
        expect(repaired.verdict.corrupt).toEqual([]);
        expect(repaired.verdict.missing).toEqual([]);
        // Local verify checks the machine's anchor against the journal, not the bucket (backup_verify.go: store-side verification is the server's scrub), so it stays green. This pins that scope rather than leaving it a surprise.
        const verify = await cli.run(['backup', 'verify', CORRUPT_NAME, '--deep']);
        expect(verify.code, `verify after repair: ${failureText(verify, 600)}`).toBe(0);
      });

      // ---- E2: CPU ceiling and read cap, on a real systemd scope ----

      /** systemd prints CPUQuotaPerSecUSec as a duration ("250ms", "1s", "1.5s"); this reads it as seconds. */
      const quotaSeconds = (raw: string): number => {
        const m = /^(\d+(?:\.\d+)?)(ms|s|min)?$/.exec(raw.trim());
        if (!m) return Number.NaN;
        const n = Number(m[1]);
        if (m[2] === 'ms') return n / 1000;
        return m[2] === 'min' ? n * 60 : n;
      };

      /** Polls every run-*.scope on the machine for `seconds` and returns each distinct CPUQuotaPerSecUSec seen. */
      const pollScopeQuotas = async (seconds: number): Promise<string[]> => {
        const script = [
          `end=$((SECONDS + ${seconds}))`,
          'while [ $SECONDS -lt $end ]; do',
          "  for u in $(systemctl list-units 'run-*.scope' --no-legend --plain | awk '{print $1}'); do",
          '    systemctl show "$u" -p CPUQuotaPerSecUSec --value',
          '  done',
          '  sleep 0.3',
          'done',
        ].join('\n');
        const put = await w1.executeViaBridge('cat > /tmp/e2e-scope-poll.sh', undefined, {
          stdin: script,
        });
        expect(put.code, 'staging the scope poller').toBe(0);
        const polled = await w1.executeViaBridge(
          'sudo bash /tmp/e2e-scope-poll.sh | sort -u',
          (seconds + 60) * 1000
        );
        return polled.stdout
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && l !== 'infinity');
      };

      const CAP_NAME = `e2ebk-cap-${tag}`;
      const CAP_BYTES_PER_S = 8_000_000;
      const CAP_IMAGE_MIB = 256;
      // E2c: the data written into the image, and the image that holds it with room for btrfs overhead.
      const CAP_FILL_MIB = 300;
      const CAP_FILL_IMAGE_MIB = 512;
      const CAP_FLOOR_S = 30;

      const workerCpus = async (): Promise<number> => {
        const n = Number((await w1.executeViaBridge('nproc')).stdout.trim().split('\n').pop());
        expect(n, 'nproc on the worker').toBeGreaterThan(0);
        return n;
      };

      test('E2a. backup snapshot --cpu-limit 25 holds the scope at 0.25 x nproc seconds and records it', async () => {
        const nproc = await workerCpus();
        cleanup.push(async () => {
          await cli.run(['repo', 'delete', CAP_NAME, '--now', '-y']);
        });
        await provisionRepo(cli, w1, CAP_NAME, M1, `${CAP_IMAGE_MIB}M`);
        // A read cap keeps the run alive long enough for the poller to see the scope.
        const poll = pollScopeQuotas(CAP_FLOOR_S + 15);
        const run = await cli.run([
          'backup',
          'snapshot',
          `${CAP_NAME}@${M1}`,
          '--cpu-limit',
          '25',
          '--read-bwlimit',
          '8M',
        ]);
        const seen = await poll;
        expect(run.code, `backup snapshot --cpu-limit 25: ${failureText(run, 800)}`).toBe(0);
        const expected = 0.25 * nproc;
        expect(
          seen.map(quotaSeconds).some((q) => Math.abs(q - expected) < 0.01),
          `no scope carried CPUQuotaPerSecUSec = ${expected}s (nproc ${nproc}); saw ${JSON.stringify(seen)}`
        ).toBe(true);
        expect(run.stdout + run.stderr, 'the snapshot record names no cpuQuota').toMatch(
          new RegExp(`"cpuQuota"\\s*:\\s*"${Math.round(25 * nproc)}%"`)
        );
      });

      test('E2b. the unit file of a bound strategy carries the CPUQuota of its limit', async () => {
        const name = `e2e-e2b-${tag}`;
        cleanup.push(async () => {
          await cli.run(['backup', 'strategy', 'unbind', name, '-m', M1]);
          await cli.run(['backup', 'strategy', 'remove', name]);
          await cli.run(['backup', 'schedule', '-m', M1]);
        });
        // K7's strategy still holds the destination name `hosted` until the describe's teardown, and a destination name is unique across strategies, so it is released first.
        // Nothing after E2b reads K7's strategy (its own cleanup runs at the describe's teardown and tolerates it gone), so it needs no restore; a failed release is named here instead of surfacing as a misleading `strategy set` error.
        const unbound = await cli.run(['backup', 'strategy', 'unbind', STRATEGY, '-m', M1]);
        expect(unbound.code, `releasing ${STRATEGY}, unbind: ${failureText(unbound, 600)}`).toBe(0);
        const removed = await cli.run(['backup', 'strategy', 'remove', STRATEGY]);
        expect(removed.code, `releasing ${STRATEGY}, remove: ${failureText(removed, 600)}`).toBe(0);
        const set = await cli.run([
          'backup',
          'strategy',
          'set',
          name,
          '--destination',
          'hosted',
          '--cron',
          '0 4 * * *',
          '--include',
          REPO_NAME,
        ]);
        expect(set.code, `strategy set: ${failureText(set, 600)}`).toBe(0);
        // --cpu-limit applies to the whole strategy, so the CLI refuses it beside --destination: a second set carries it.
        const limit = await cli.run(['backup', 'strategy', 'set', name, '--cpu-limit', '25']);
        expect(limit.code, `strategy set --cpu-limit: ${failureText(limit, 600)}`).toBe(0);
        const bind = await cli.run(['backup', 'strategy', 'bind', name, '-m', M1]);
        expect(bind.code, `strategy bind: ${failureText(bind, 600)}`).toBe(0);
        const schedule = await cli.run(['backup', 'schedule', '-m', M1]);
        expect(schedule.code, `backup schedule: ${failureText(schedule, 600)}`).toBe(0);
        const nproc = await workerCpus();
        const unit = await w1.executeViaBridge(
          `sudo cat /etc/systemd/system/${scheduleServiceUnit(name)}`
        );
        expect(unit.stdout, 'the unit file has no CPUQuota line').toContain(
          `CPUQuota=${Math.round(25 * nproc)}%`
        );
      });

      test(`E2c. --read-bwlimit 8M on a ${CAP_FILL_IMAGE_MIB} MiB image holding ${CAP_FILL_MIB} MiB takes at least ${CAP_FLOOR_S} s`, async () => {
        // E2a ran its snapshot under the cap on a 256 MiB image; a fresh repo holding real data (CAP_FILL_IMAGE_MIB) is the clean measurement.
        const name = `${CAP_NAME}-b`;
        cleanup.push(async () => {
          await cli.run(['repo', 'delete', name, '--now', '-y']);
        });
        // The uploader reads only the cells that hold data (a fresh image is mostly zero: 15 of 64 cells were read, which is 62.9 MB and 8 s at 8 MB/s), so the floor needs the image to HOLD more than 30 s x 8 MB/s of data.
        const repo = await provisionRepo(cli, w1, name, M1, `${CAP_FILL_IMAGE_MIB}M`);
        // Registered after the delete above, so it runs first: a failed fill or unmount below must not leave the image mounted under `repo delete`.
        cleanup.push(async () => w1.repositoryUnmount(repo.guid, DS, repo.networkId));
        const mounted = await w1.repositoryMount(repo.guid, repo.credential, DS, repo.networkId);
        expect(
          mounted.code,
          `mounting ${repo.guid}: ${w1.getCombinedOutput(mounted).slice(-600)}`
        ).toBe(0);
        const write = await w1.executeViaBridge(
          `sudo dd if=/dev/urandom of="${DS}/mounts/${repo.guid}/fill.bin" bs=1M count=${CAP_FILL_MIB} conv=notrunc status=none && sync`,
          600_000
        );
        expect(write.code, `fill ${repo.guid}: ${w1.getCombinedOutput(write)}`).toBe(0);
        const unmounted = await w1.repositoryUnmount(repo.guid, DS, repo.networkId);
        expect(
          unmounted.code,
          `unmounting ${repo.guid}: ${w1.getCombinedOutput(unmounted).slice(-600)}`
        ).toBe(0);
        const started = Date.now();
        const run = await cli.run(['backup', 'snapshot', `${name}@${M1}`, '--read-bwlimit', '8M']);
        const seconds = (Date.now() - started) / 1000;
        expect(run.code, `capped snapshot: ${failureText(run, 800)}`).toBe(0);
        expect(
          seconds,
          `${CAP_FILL_MIB} MiB of data at ${CAP_BYTES_PER_S} B/s took ${seconds}s; record: ${run.stdout.slice(-2500)}`
        ).toBeGreaterThanOrEqual(CAP_FLOOR_S);
      });

      // ---- E3: local image, the regression form of local-image L1 ----

      const IMG_NAME = `e2ebk-img-${tag}`;
      const IMG_COPY = `${IMG_NAME}-copy`;

      const snapshotDirs = async (): Promise<string[]> => {
        const r = await w1.executeViaBridge(
          `sudo ls -A "${DS}/repositories" | grep '^\\.snapshot-' || true`
        );
        return r.stdout.split('\n').filter(Boolean);
      };

      const sha256OfFile = (file: string): Promise<string> =>
        new Promise((resolve, reject) => {
          const hash = createHash('sha256');
          createReadStream(file)
            .on('data', (chunk) => hash.update(chunk))
            .on('end', () => resolve(hash.digest('hex')))
            .on('error', reject);
        });

      test('E3a/b. an INT-interrupted download leaves no .snapshot-*; the rerun and an upload --as are byte-identical', async () => {
        const dir = mkdtempSync(path.join(os.tmpdir(), 'e2e-bdl-'));
        cleanup.push(async () => {
          await cli.run(['repo', 'delete', IMG_NAME, '--now', '-y']);
        });
        await provisionRepo(cli, w1, IMG_NAME, M1, '256M');

        // 4M/s over a 256 MiB image runs about a minute, so the INT at 8 s lands mid-transfer.
        const child = cli.spawn([
          'backup',
          'download',
          `${IMG_NAME}@${M1}`,
          '--to',
          dir,
          '--bwlimit',
          '4M',
        ]);
        const exit = new Promise<number | null>((resolve) => child.on('close', resolve));
        await new Promise((r) => setTimeout(r, 8000));
        child.kill('SIGINT');
        expect(await exit, 'the download ended 0 before the interrupt').not.toBe(0);
        // The machine drops the snapshot of an interrupted export within 90 s.
        const deadline = Date.now() + 90_000;
        let left = await snapshotDirs();
        while (left.length > 0 && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 3000));
          left = await snapshotDirs();
        }
        expect(left, 'an interrupted download left a .snapshot-* on the machine').toEqual([]);

        const rerun = await cli.run(['backup', 'download', `${IMG_NAME}@${M1}`, '--to', dir]);
        expect(rerun.code, `rerun: ${failureText(rerun, 800)}`).toBe(0);
        const down = await cli.run(['repo', 'down', `${IMG_NAME}@${M1}`]);
        expect(down.code, `repo down: ${failureText(down, 400)}`).toBe(0);
        const guid = repoIdentity(cli, IMG_NAME).guid;
        const machineSha = await imageSha(w1, guid);
        const found = execFileSync('find', [dir, '-name', `${IMG_NAME}.*.img`, '-type', 'f'], {
          encoding: 'utf8',
        })
          .split('\n')
          .filter(Boolean);
        expect(
          found,
          `expected exactly one ${IMG_NAME}.*.img under ${dir}, found: ${found.join(', ')}`
        ).toHaveLength(1);
        const file = found[0];
        expect(await sha256OfFile(file), 'the downloaded file differs from the machine image').toBe(
          machineSha
        );

        cleanup.push(async () => {
          await cli.run(['repo', 'delete', IMG_COPY, '--now', '-y']);
        });
        // No --up here: mounting rewrites the btrfs superblock inside the LUKS image, so a hash taken after the repo came up differs from the source whatever the upload did (measured: the sha after `--up` differed). The copy is hashed as uploaded, then brought up.
        const up = await cli.run(['backup', 'upload', file, '--to', M1, '--as', IMG_COPY]);
        expect(up.code, `upload --as: ${failureText(up, 800)}`).toBe(0);
        const copy = repoIdentity(cli, IMG_COPY);
        expect(copy.guid, 'upload --as kept the source GUID').not.toBe(guid);
        expect(await imageSha(w1, copy.guid), 'the uploaded copy differs from the source').toBe(
          machineSha
        );
        // `repo up` cannot stand in for `--up`: the copy has no licence until the upload's own deploy step files one, so a second upload carries the "comes up" half.
        const IMG_UP = `${IMG_COPY}-up`;
        cleanup.push(async () => {
          await cli.run(['repo', 'delete', IMG_UP, '--now', '-y']);
        });
        const upped = await cli.run(['backup', 'upload', file, '--to', M1, '--as', IMG_UP, '--up']);
        expect(upped.code, `upload --as --up: ${failureText(upped, 3000)}`).toBe(0);
      });

      test('E3c. a kill -9 of export leaves a stale transfer that prune removes, and prune spares a held .lock', async () => {
        expect(await snapshotDirs(), 'a stale snapshot is present before the kill').toEqual([]);
        const dir = mkdtempSync(path.join(os.tmpdir(), 'e2e-bdl-kill-'));
        const child = cli.spawn([
          'backup',
          'download',
          `${IMG_NAME}@${M1}`,
          '--to',
          dir,
          '--bwlimit',
          '2M',
        ]);
        const exit = new Promise((resolve) => child.on('close', resolve));
        await new Promise((r) => setTimeout(r, 10_000));
        // The bracketed first letter keeps the pattern from matching the shell that runs pkill.
        await w1.executeViaBridge(`sudo pkill -9 -f '[r]enet backup export'`);
        child.kill('SIGKILL');
        await exit;
        // A SIGKILLed process can take a moment to leave the table.
        const alive = await w1.executeViaBridge(
          `for _ in 1 2 3 4 5; do pgrep -f '[r]enet backup export' >/dev/null || exit 0; sleep 1; done; pgrep -f '[r]enet backup export'`
        );
        expect(alive.stdout.trim(), 'renet backup export survived the kill -9').toBe('');
        expect(
          (await snapshotDirs()).length,
          'killing export left no stale .snapshot-* to prune'
        ).toBeGreaterThan(0);

        // A held lock must survive the same prune.
        const lockPath = `${DS}/repositories/.lock-${randomUUID()}`;
        const holder = await w1.executeViaBridge(
          `sudo bash -c 'touch "${lockPath}"; nohup flock -x "${lockPath}" sleep 120 >/dev/null 2>&1 &'`
        );
        expect(holder.code, 'holding the lock').toBe(0);
        try {
          const dry = await cli.run(['machine', 'prune', M1, '--dry-run']);
          expect(bothChannels(dry), 'prune --dry-run does not list the stale snapshot').toContain(
            '.snapshot-'
          );
          const pruned = await cli.run(['machine', 'prune', M1]);
          expect(pruned.code, `machine prune: ${failureText(pruned, 600)}`).toBe(0);
          expect(await snapshotDirs(), 'prune left the stale snapshot').toEqual([]);
          const lock = await w1.executeViaBridge(
            `sudo test -e "${lockPath}" && echo kept || echo gone`
          );
          expect(lock.stdout.trim(), 'prune deleted a .lock file that a process still held').toBe(
            'kept'
          );
        } finally {
          await w1.executeViaBridge(
            `sudo pkill -f '[f]lock -x ${lockPath}'; sudo rm -f "${lockPath}"`
          );
        }
      });
    }
  });
