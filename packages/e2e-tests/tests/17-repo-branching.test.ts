import { expect, test } from '@playwright/test';
import {
  DEFAULT_DATASTORE_PATH,
  DEFAULT_NETWORK_ID,
  FORK_NETWORK_ID_A,
  FORK_NETWORK_ID_B,
  TEST_PASSWORD,
} from '../src/constants';
import { e2eRepoGuid, installRepoLicence } from '../src/utils/licence';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';

/**
 * Git-like branching + delta regression (issue #75) @bridge
 *
 * Runs the real renet commands over the bridge across the Bridge-Workers OS
 * matrix (ubuntu/debian/fedora/opensuse/oracle). Each describe is a regression
 * guard for a bug found during the round-1..3 VM validation:
 *   - branching lifecycle (commit/log/checkout/whole-image merge)
 *   - immutable fork refuses to mount, writable checkout mounts
 *   - per-file three-way merge unlocks via password + resolves conflicts
 *     (regression for "no keyfile found" and the conflict-report noise)
 *   - cross-machine flag-free delta re-push of a fork + delta pull, byte-identical
 *
 * commit/checkout/log/merge/delta params are not in the functions once test-mode
 * flag allowlist, so these drive the renet CLI directly via executeViaBridge
 * (the createRepositoryFork pattern). Names are renet on-disk names (the fork's
 * --tag IS its image name; the rdc `name:tag` compositing is a config concern).
 */

const DS = DEFAULT_DATASTORE_PATH;
const stamp = Date.now();

/** Extract the sha256 hex from possibly-noisy command output (SSH host-key warnings). */
const extractSha = (s: string): string => (/[0-9a-f]{64}/.exec(s) ?? [''])[0];

test.describe
  .serial('Repository Branching @bridge', () => {
    let runner: RenetFunctionsTestRunner;
    const repo = e2eRepoGuid();
    const commitGuid = e2eRepoGuid();
    const checkoutFork = e2eRepoGuid();
    const commitMessage = 'phase17 bridge commit';

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      await runner.resetWorkerState();
      const initResult = await runner.datastoreInitPool('10G', DS, true);
      if (!runner.isSuccess(initResult)) {
        console.error('[Setup] Datastore init failed:', runner.getCombinedOutput(initResult));
      }
      await runner.repositoryNew(repo, '1G', TEST_PASSWORD, DS);
    });

    test.afterAll(async () => {
      await runner.repositoryUnmount(repo, DS, DEFAULT_NETWORK_ID).catch(() => {});
      await runner.repositoryRm(checkoutFork, DS).catch(() => {});
      await runner.repositoryRm(commitGuid, DS).catch(() => {});
      await runner.repositoryRm(repo, DS).catch(() => {});
    });

    test('commit freezes the working fork into an immutable commit', async () => {
      const result = await runner.repositoryCommit(repo, commitGuid, commitMessage, DS);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('log reports the commit message', async () => {
      const result = await runner.repositoryLog(commitGuid, DS);
      expect(runner.isSuccess(result)).toBe(true);
      expect(runner.getCombinedOutput(result)).toContain(commitMessage);
    });

    test('checkout reflink-clones the commit into a writable fork', async () => {
      const result = await runner.repositoryCheckout(commitGuid, checkoutFork, DS);
      expect(runner.isSuccess(result)).toBe(true);
      expect(await runner.repositoryExists(checkoutFork, DS)).toBe(true);
    });

    test('whole-image merge fast-forwards a down working fork to the commit', async () => {
      await runner.repositoryUnmount(repo, DS, DEFAULT_NETWORK_ID);
      const result = await runner.repositoryMerge(repo, commitGuid, DS);
      expect(runner.isSuccess(result)).toBe(true);
    });
  });

test.describe
  .serial('Immutable forks @bridge', () => {
    let runner: RenetFunctionsTestRunner;
    const parent = e2eRepoGuid();
    const immutable = e2eRepoGuid();
    const writable = e2eRepoGuid();

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      await runner.datastoreInitPool('10G', DS, true);
      await runner.repositoryNew(parent, '1G', TEST_PASSWORD, DS);
      await runner.repositoryUnmount(parent, DS, DEFAULT_NETWORK_ID).catch(() => {});
    });

    test.afterAll(async () => {
      await runner.repositoryRm(writable, DS).catch(() => {});
      await runner.repositoryRm(immutable, DS).catch(() => {});
      await runner.repositoryRm(parent, DS).catch(() => {});
    });

    test('an immutable fork refuses to mount, a writable checkout of it mounts', async () => {
      const fork = await runner.repositoryForkImmutable(parent, immutable, DS);
      expect(runner.isSuccess(fork)).toBe(true);

      // Mount MUST be refused for the immutable fork (the never-mount invariant). It has a network of its own, as the writable one below: renet refuses a network that another repository of the machine has before it looks at anything else.
      const mount = await runner.repositoryMount(immutable, TEST_PASSWORD, DS, FORK_NETWORK_ID_A);
      expect(runner.isSuccess(mount)).toBe(false);
      expect(runner.getCombinedOutput(mount).toLowerCase()).toContain('immutable');

      // Reflink-clone it into a writable fork → that one mounts.
      const co = await runner.repositoryCheckout(immutable, writable, DS);
      expect(runner.isSuccess(co)).toBe(true);
      const mount2 = await runner.repositoryMount(writable, TEST_PASSWORD, DS, FORK_NETWORK_ID_B);
      expect(runner.isSuccess(mount2)).toBe(true);
      await runner.repositoryUnmount(writable, DS, FORK_NETWORK_ID_B).catch(() => {});
    });
  });

test.describe
  .serial('Per-file three-way merge @bridge', () => {
    let runner: RenetFunctionsTestRunner;
    const work = e2eRepoGuid();
    const base = e2eRepoGuid(); // immutable commit = common ancestor
    const ours = e2eRepoGuid();
    const theirs = e2eRepoGuid();

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      await runner.datastoreInitPool('10G', DS, true);
      // Baseline → commit C0 (the common ancestor) → two checkouts.
      await runner.repositoryNew(work, '1G', TEST_PASSWORD, DS);
      await runner.writeFileToRepository(work, 'fileX.txt', 'base-X', DS);
      await runner.writeFileToRepository(work, 'fileY.txt', 'base-Y', DS);
      await runner.repositoryCommit(work, base, 'tw base', DS);
      await runner.repositoryCheckout(base, ours, DS);
      await runner.repositoryCheckout(base, theirs, DS);
      // Each checkout has a network of its own: a mount that is refused would leave the files below in a plain folder, and the merge without a conflict.
      // Two-sided divergence: fileX conflicts; fileOurs/fileZ are one-sided.
      const oursMount = await runner.repositoryMount(ours, TEST_PASSWORD, DS, FORK_NETWORK_ID_A);
      expect(runner.isSuccess(oursMount)).toBe(true);
      await runner.writeFileToRepository(ours, 'fileX.txt', 'ours-X', DS);
      await runner.writeFileToRepository(ours, 'fileOurs.txt', 'ours-only', DS);
      await runner.repositoryUnmount(ours, DS, FORK_NETWORK_ID_A);
      const theirsMount = await runner.repositoryMount(
        theirs,
        TEST_PASSWORD,
        DS,
        FORK_NETWORK_ID_B
      );
      expect(runner.isSuccess(theirsMount)).toBe(true);
      await runner.writeFileToRepository(theirs, 'fileX.txt', 'theirs-X', DS);
      await runner.writeFileToRepository(theirs, 'fileZ.txt', 'theirs-Z', DS);
      await runner.repositoryUnmount(theirs, DS, FORK_NETWORK_ID_B);
    });

    test.afterAll(async () => {
      const networks = [
        [ours, FORK_NETWORK_ID_A],
        [theirs, FORK_NETWORK_ID_B],
        [base, DEFAULT_NETWORK_ID],
        [work, DEFAULT_NETWORK_ID],
      ];
      for (const [r, network] of networks) {
        await runner.repositoryUnmount(r, DS, network).catch(() => {});
        await runner.repositoryRm(r, DS).catch(() => {});
      }
    });

    test('resolve=theirs succeeds on an ordinary fork (unlocks via password) and merges three-way', async () => {
      // PRIMARY regression for "no keyfile found for the merge lineage": ordinary forks have no keyfile, so a three-way merge must unlock the lineage with the repo password. A success here proves that path. The per-file RESOLUTION correctness (conflict → theirs, one-sided files kept) is covered deterministically by pkg/repomerge unit tests + the renet btrfs integration tests + the
      // renet command-level validation — re-reading the merged mount here is flaky (post-swap remount of a same-ext4-UUID clone lineage over two-hop SSH), so it is intentionally not asserted.
      const result = await runner.repositoryMerge(ours, theirs, DS, {
        resolve: 'theirs',
        base,
        password: TEST_PASSWORD,
      });
      expect(runner.isSuccess(result)).toBe(true);
      expect(runner.getCombinedOutput(result)).toContain('three-way');
    });
  });

test.describe
  .serial('Cross-machine delta @bridge @multi-machine', () => {
    let runner: RenetFunctionsTestRunner;
    let multiMachine = false;
    const repo = e2eRepoGuid();
    const base1 = e2eRepoGuid(); // retained base after the first push
    const base2 = e2eRepoGuid(); // retained base after the delta re-push

    const sha = async (where: 'w1' | 'w2'): Promise<string> => {
      const cmd = `sudo sha256sum "${DS}/repositories/${repo}" | cut -d' ' -f1`;
      const r =
        where === 'w1' ? await runner.executeViaBridge(cmd) : await runner.executeOnWorker2(cmd);
      return extractSha(runner.getCombinedOutput(r));
    };

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      multiMachine = runner.getWorkerVMs().length >= 2;
      if (!multiMachine) return;
      await runner.datastoreInitPool('10G', DS, true);
      await runner.repositoryNew(repo, '1G', TEST_PASSWORD, DS);
      await runner.writeFileToRepository(repo, 'marker.txt', `v1-${stamp}`, DS);
      await runner.repositoryUnmount(repo, DS, DEFAULT_NETWORK_ID).catch(() => {});
    });

    test.afterAll(async () => {
      if (!multiMachine) return;
      await runner.repositoryRm(repo, DS).catch(() => {});
      for (const g of [base1, base2]) {
        await runner.executeViaBridge(`sudo rm -f "${DS}/repositories/${g}"`).catch(() => {});
        await runner.executeOnWorker2(`sudo rm -f "${DS}/repositories/${g}"`).catch(() => {});
      }
    });

    test('first push retains a base on both ends', async () => {
      test.skip(!multiMachine, 'needs two workers');
      const result = await runner.deltaPushToMachine(repo, runner.getWorkerVM2(), DS, {
        retainBase: base1,
      });
      expect(runner.isSuccess(result)).toBe(true);
      expect(await sha('w1')).toBe(await sha('w2'));
    });

    test('flag-free delta re-push of an existing fork is byte-identical', async () => {
      test.skip(!multiMachine, 'needs two workers');
      // Modify, then re-push with a delta base but NO --force: regression for the fork-exists guard blocking a verified delta re-push.
      await runner.repositoryMount(repo, TEST_PASSWORD, DS);
      await runner.writeFileToRepository(repo, 'marker.txt', `v2-${stamp}`, DS);
      await runner.repositoryUnmount(repo, DS, DEFAULT_NETWORK_ID);
      const result = await runner.deltaPushToMachine(repo, runner.getWorkerVM2(), DS, {
        deltaBase: base1,
        retainBase: base2,
      });
      expect(runner.isSuccess(result)).toBe(true);
      expect(runner.getCombinedOutput(result)).toContain('delta');
      expect(await sha('w1')).toBe(await sha('w2'));
    });

    test('delta pull --force leaves a used copy alone, and replaces it once it is put aside, byte-identical', async () => {
      test.skip(!multiMachine, 'needs two workers');
      // Diverge worker1 locally, then pull worker2's version back. A copy that was used since it was sent is not replaced, with --force neither: a person puts it aside first, and the pull is repeated. Also a regression for `pull --force` being a no-op (bridge never forwarded force).
      await runner.repositoryMount(repo, TEST_PASSWORD, DS);
      await runner.writeFileToRepository(repo, 'marker.txt', `local-${stamp}`, DS);
      await runner.repositoryUnmount(repo, DS, DEFAULT_NETWORK_ID);
      const pull = () =>
        runner.deltaPullFromMachine(repo, runner.getWorkerVM2(), DS, {
          deltaBase: base2,
          force: true,
        });
      const used = await sha('w1');
      const refused = await pull();
      expect(runner.isSuccess(refused)).toBe(false);
      expect(runner.getCombinedOutput(refused)).toContain('was not replaced');
      expect(await sha('w1'), 'the refused pull changed the copy').toBe(used);

      const aside = await runner.executeViaBridge(
        `sudo renet repository put-aside --name "${repo}" --datastore "${DS}"`
      );
      expect(runner.isSuccess(aside), `put-aside: ${runner.getCombinedOutput(aside)}`).toBe(true);
      const result = await pull();
      expect(runner.isSuccess(result), `pull: ${runner.getCombinedOutput(result)}`).toBe(true);
      expect(await sha('w1')).toBe(await sha('w2'));
    });
  });

test.describe
  .serial('Promote (fork → grand swap) @bridge', () => {
    // repository_promote had no live dispatch site (allowlist-only). Prove the swap (spec 03 §5.4: "make a validated fork the production repository under
    // its parent name"; both records must live in the same datastore) with the
    // delta block's mount-free image-sha technique — remounting the swapped grand over two-hop SSH is the flaky path this suite deliberately avoids.
    let runner: RenetFunctionsTestRunner;
    const grand = e2eRepoGuid();
    const fork = e2eRepoGuid();

    const imageSha = async (name: string): Promise<string> => {
      const r = await runner.executeViaBridge(
        `sudo sha256sum "${DS}/repositories/${name}" | cut -d' ' -f1`
      );
      return extractSha(runner.getCombinedOutput(r));
    };

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      await runner.datastoreInitPool('10G', DS, true);
      await runner.repositoryNew(grand, '1G', TEST_PASSWORD, DS);
      await runner.writeFileToRepository(grand, 'marker.txt', `grand-v1-${stamp}`, DS);
      await runner.repositoryUnmount(grand, DS, DEFAULT_NETWORK_ID).catch(() => {});
    });

    test.afterAll(async () => {
      for (const network of [FORK_NETWORK_ID_A, DEFAULT_NETWORK_ID]) {
        await runner.repositoryUnmount(fork, DS, network).catch(() => {});
      }
      await runner.repositoryUnmount(grand, DS, DEFAULT_NETWORK_ID).catch(() => {});
      for (const r of [fork, grand]) {
        await runner.repositoryRm(r, DS).catch(() => {});
      }
    });

    test('promote swaps a writable fork data into the grand (same-datastore)', async () => {
      // A WRITABLE fork of the grand (no --immutable), diverged with its own data.
      const forkLicence = await installRepoLicence(runner.executeViaBridge.bind(runner), {
        repositoryGuid: fork,
        kind: 'fork',
        grandGuid: grand,
        datastorePath: DS,
      });
      expect(
        runner.isSuccess(forkLicence),
        `fork licence: ${runner.getCombinedOutput(forkLicence)}`
      ).toBe(true);
      const forkRes = await runner.executeViaBridge(
        `sudo renet repository fork --name "${grand}" --tag "${fork}" --datastore "${DS}"`
      );
      expect(runner.isSuccess(forkRes), `writable fork: ${runner.getCombinedOutput(forkRes)}`).toBe(
        true
      );
      // The fork has a network of its own: the one of the grand is refused, and then the file below would not be in the fork.
      const forkMount = await runner.repositoryMount(fork, TEST_PASSWORD, DS, FORK_NETWORK_ID_A);
      expect(runner.isSuccess(forkMount)).toBe(true);
      await runner.writeFileToRepository(fork, 'marker.txt', `fork-v2-${stamp}`, DS);
      await runner.repositoryUnmount(fork, DS, FORK_NETWORK_ID_A).catch(() => {});

      const grandBefore = await imageSha(grand);
      const forkBefore = await imageSha(fork);
      // They genuinely diverged (otherwise the swap proof below is vacuous).
      expect(grandBefore).not.toBe(forkBefore);

      const promote = await runner.repositoryPromote(grand, fork, DS);
      expect(runner.isSuccess(promote), `promote: ${runner.getCombinedOutput(promote)}`).toBe(true);

      // The grand now carries the FORK's data: its image bytes changed and match the fork's pre-promote image. Content proof, not exit code alone.
      const grandAfter = await imageSha(grand);
      expect(grandAfter, 'grand image unchanged after promote').not.toBe(grandBefore);
      expect(grandAfter, 'grand did not take the fork image').toBe(forkBefore);
    });
  });
