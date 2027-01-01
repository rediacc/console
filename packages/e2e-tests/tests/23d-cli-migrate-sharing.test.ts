import { expect, test } from '@playwright/test';
import { CliMigrateSuite, canRun, failureText, M1, M2 } from '../src/utils/cliMigrateHarness';

// Suite 23d, box F4 of agent/plans/PLAN-family-loop-migrate.md: extent sharing across a push to a second machine. A file of its own since 2026-12-24, when a run on GitHub measured the leg that held it with 23c at 13.6 minutes.
const MIB = 1024 * 1024;
const APP_SHARE = 'e2ecli-fam-share';
const APP_CONTROL = 'e2ecli-fam-ctl';
const TAG_A = 'fa';

test.describe
  .serial('rdc repo push shares extents between a fork and its grand (CLI-driven) @cli @migrate @landlock', () => {
    test.setTimeout(900_000);

    const s = new CliMigrateSuite([APP_SHARE, APP_CONTROL]);

    // Fails closed rather than skipping, as 23c does.
    test.beforeAll(async () => {
      expect(canRun, 'Requires two worker VMs (machine-11 / machine-12) in VM_WORKERS').toBe(true);
      await s.setup();
    });

    test.afterAll(async () => {
      await s.teardown();
    });

    test('1. a seeded push of a fork shares its unwritten extents with the grand on the destination', async () => {
      const rsync = await s.w1.executeViaBridge('rsync --version | head -1');
      test.info().annotations.push({ type: 'rsync', description: rsync.stdout.trim() });

      const grand = await s.seedRepo(APP_SHARE, () => '    true', '2G');
      await s.writeRandom(s.w1, grand, 'grand.bin', 256);
      const fork = await s.forkRepo(APP_SHARE, TAG_A);
      await s.writeRandom(s.w1, fork, 'fork.bin', 64);
      await s.unmount(s.w1, fork);
      await s.unmount(s.w1, grand);

      // The grand first, then the fork: the CLI seeds the fork's push from its parent and grand GUIDs.
      const pushGrand = await s.cli.run(['repo', 'push', `${APP_SHARE}@${M1}`, '--to', M2]);
      expect(pushGrand.code, `push grand: ${failureText(pushGrand, 600)}`).toBe(0);
      // The measure is what each push adds to machine-12's allocated data: a shared extent adds nothing. A per-image "Exclusive" count cannot tell, because every push also reflink-retains its image as a delta base there (see imageTotalBytes).
      const beforeFork = await s.dataUsedBytes(s.w2);
      const pushFork = await s.cli.run(['repo', 'push', `${APP_SHARE}:${TAG_A}@${M1}`, '--to', M2]);
      expect(pushFork.code, `push fork: ${failureText(pushFork, 600)}`).toBe(0);
      const seeded = (await s.dataUsedBytes(s.w2)) - beforeFork;
      expect(await s.imageExists(s.w2, fork), 'the fork image is missing on machine-12').toBe(true);

      // Control: an independent repository with the same amount of data shares nothing on the destination, so a measure that cannot tell shared from unshared fails here. Its push is the same command as the measured fork push (no `--force`: the control is new on M2), so lineage is the only difference between the two.
      const control = await s.seedRepo(APP_CONTROL, () => '    true', '2G');
      await s.writeRandom(s.w1, control, 'control.bin', 256);
      await s.unmount(s.w1, control);
      const beforeControl = await s.dataUsedBytes(s.w2);
      const pushControl = await s.cli.run(['repo', 'push', `${APP_CONTROL}@${M1}`, '--to', M2]);
      expect(pushControl.code, `push control: ${failureText(pushControl, 600)}`).toBe(0);
      const unshared = (await s.dataUsedBytes(s.w2)) - beforeControl;

      test
        .info()
        .annotations.push({ type: 'stored', description: `fork ${seeded} control ${unshared}` });
      expect(
        unshared,
        'the control push stored no new data, so the measure cannot fail'
      ).toBeGreaterThan(200 * MIB);
      expect(seeded, 'the seeded fork rewrote extents it shares with its grand').toBeLessThan(
        96 * MIB
      );
    });
  });
