import { expect, test } from '@playwright/test';
import { CliMigrateSuite, canRun, DS, M1, M2 } from '../src/utils/cliMigrateHarness';

// Suite 23c, boxes M1 and F4 of agent/plans/PLAN-family-loop-migrate.md: extent sharing across a push to a second machine (test 1), and `rdc repo migrate` moving a grand together with its forks (tests 2-4). Gated on TWO worker VMs (machine-11 / machine-12) and, like 23a and 23b, never run at the same time as them on one fleet: all three share the e2e-cli config.
const MIB = 1024 * 1024;
const APP_SHARE = 'e2ecli-fam-share';
const APP_CONTROL = 'e2ecli-fam-ctl';
const APP_MOVE = 'e2ecli-fam-move';
const APP_KILL = 'e2ecli-fam-kill';
const TAG_A = 'fa';
const TAG_B = 'fb';

test.describe
  .serial('rdc migrate moves a family (CLI-driven) @cli @migrate @landlock', () => {
    test.setTimeout(900_000);

    const s = new CliMigrateSuite([APP_SHARE, APP_CONTROL, APP_MOVE, APP_KILL]);

    // Fails closed rather than skipping: every config that selects 23c (CLI_SUITE=1 on CI, the vm:check cli-migrate-23 leg, a local run) is meant to have both workers, so a missing one is a broken fleet, not a reason to report nothing.
    test.beforeAll(async () => {
      expect(canRun, 'Requires two worker VMs (machine-11 / machine-12) in VM_WORKERS').toBe(true);
      await s.setup();
    });

    test.afterAll(async () => {
      await s.teardown();
    });

    // A grand with `grandMib` written into it and two forks that wrote `forkMib` each, on machine-11.
    const buildFamily = async (
      name: string,
      size: string,
      grandMib: number,
      forkMib: number
    ): Promise<{ grand: string; forks: string[] }> => {
      const grand = await s.seedRepo(name, () => '    true', size);
      await s.writeRandom(s.w1, grand, 'grand.bin', grandMib);
      const forks: string[] = [];
      for (const tag of [TAG_A, TAG_B]) {
        const guid = await s.forkRepo(name, tag);
        await s.writeRandom(s.w1, guid, `${tag}.bin`, forkMib);
        forks.push(guid);
      }
      return { grand, forks };
    };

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
      expect(pushGrand.code, `push grand: ${pushGrand.stderr.slice(-600)}`).toBe(0);
      // The measure is what each push adds to machine-12's allocated data: a shared extent adds nothing. A per-image "Exclusive" count cannot tell, because every push also reflink-retains its image as a delta base there (see imageTotalBytes).
      const beforeFork = await s.dataUsedBytes(s.w2);
      const pushFork = await s.cli.run(['repo', 'push', `${APP_SHARE}:${TAG_A}@${M1}`, '--to', M2]);
      expect(pushFork.code, `push fork: ${pushFork.stderr.slice(-600)}`).toBe(0);
      const seeded = (await s.dataUsedBytes(s.w2)) - beforeFork;
      expect(await s.imageExists(s.w2, fork), 'the fork image is missing on machine-12').toBe(true);

      // Control: an independent repository with the same amount of data shares nothing on the destination, so a measure that cannot tell shared from unshared fails here. Its push is the same command as the measured fork push (no `--force`: the control is new on M2), so lineage is the only difference between the two.
      const control = await s.seedRepo(APP_CONTROL, () => '    true', '2G');
      await s.writeRandom(s.w1, control, 'control.bin', 256);
      await s.unmount(s.w1, control);
      const beforeControl = await s.dataUsedBytes(s.w2);
      const pushControl = await s.cli.run(['repo', 'push', `${APP_CONTROL}@${M1}`, '--to', M2]);
      expect(pushControl.code, `push control: ${pushControl.stderr.slice(-600)}`).toBe(0);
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

    test('2. a grand with two forks migrates in one command, placement flips once and sharing holds', async () => {
      const writtenMib = 32;
      const { grand, forks } = await buildFamily(APP_MOVE, '1G', 96, writtenMib);
      expect(await s.placementOf(APP_MOVE)).toBe(M1);

      const beforeMigrate = await s.dataUsedBytes(s.w2);
      const mig = await s.cli.run(['repo', 'migrate', `${APP_MOVE}@${M1}`, '--to', M2]);
      expect(mig.code, `family migrate: ${(mig.stdout + mig.stderr).slice(-1000)}`).toBe(0);

      // One flip for the whole family, and every member on machine-12 only.
      expect(await s.placementOf(APP_MOVE)).toBe(M2);
      for (const guid of [grand, ...forks]) {
        expect(await s.imageExists(s.w2, guid), `${guid} missing on machine-12`).toBe(true);
        expect(await s.imageExists(s.w1, guid), `${guid} left on machine-11`).toBe(false);
        const up = await s.w2.executeViaBridge(`mountpoint -q ${DS}/mounts/${guid}`);
        expect(up.code, `${guid} is not up on machine-12`).toBe(0);
      }
      // Each fork kept the grand's extents: the family added the grand's own size to machine-12 plus at most what each fork wrote and 32 MiB, where two unshared forks would add two more grands.
      const stored = (await s.dataUsedBytes(s.w2)) - beforeMigrate;
      const grandBytes = await s.imageTotalBytes(s.w2, grand);
      test
        .info()
        .annotations.push({ type: 'stored', description: `family ${stored} grand ${grandBytes}` });
      expect(stored, 'a fork lost its sharing with the grand on machine-12').toBeLessThan(
        grandBytes + forks.length * (writtenMib + 32) * MIB
      );
    });

    test('3. a migrate killed after the grand cutover leaves placement on the source and a re-run completes', async () => {
      const { grand, forks } = await buildFamily(APP_KILL, '1G', 64, 16);

      // The progress line of the second member means the grand's job finished its cutover; the process dies there.
      const child = s.cli.spawn(['repo', 'migrate', `${APP_KILL}@${M1}`, '--to', M2]);
      let seen = '';
      const exited = new Promise<void>((resolve) => child.on('close', () => resolve()));
      const killed = new Promise<boolean>((resolve) => {
        const watch = (chunk: Buffer) => {
          seen += chunk.toString();
          if (seen.includes(`${APP_KILL}:`) && /\(2\/3\)/.test(seen)) {
            child.kill('SIGKILL');
            resolve(true);
          }
        };
        child.stdout?.on('data', watch);
        child.stderr?.on('data', watch);
        void exited.then(() => resolve(false));
      });
      expect(
        await killed,
        `the migrate ended before the second member began:\n${seen.slice(-800)}`
      ).toBe(true);
      await exited;
      expect(await s.placementOf(APP_KILL), 'placement moved before the final member').toBe(M1);
      expect(await s.imageExists(s.w1, grand), 'the source copy of the grand was deleted').toBe(
        true
      );

      const rerun = await s.cli.run(['repo', 'migrate', `${APP_KILL}@${M1}`, '--to', M2]);
      expect(rerun.code, `re-run: ${(rerun.stdout + rerun.stderr).slice(-1000)}`).toBe(0);
      expect(await s.placementOf(APP_KILL)).toBe(M2);
      for (const guid of [grand, ...forks]) {
        expect(await s.imageExists(s.w2, guid), `${guid} missing on machine-12`).toBe(true);
        expect(await s.imageExists(s.w1, guid), `${guid} left on machine-11`).toBe(false);
      }
    });

    test('4. a fork ref still exits 2, refused as a fork ref', async () => {
      // English pinned, so the refusal text below (commands.repo.migrate.forkRefError) is what an exit 2 must carry: any other usage error also exits 2.
      const fork = await s.cli.run([
        'repo',
        'migrate',
        `${APP_MOVE}:${TAG_A}`,
        '--to',
        M1,
        '--lang',
        'en',
      ]);
      const out = fork.stdout + fork.stderr;
      expect(fork.code, `fork ref: ${out.slice(-600)}`).toBe(2);
      expect(out, 'the refusal names the ref as a fork').toContain(
        `${APP_MOVE}:${TAG_A} is a fork`
      );
      expect(out, 'and teaches push and promote').toContain(
        `rdc repo promote ${APP_MOVE}:${TAG_A}`
      );
    });
  });
