import { expect, test } from '@playwright/test';
import { CliMigrateSuite, canRun, DS, M1, M2 } from '../src/utils/cliMigrateHarness';

// Suite 23c, box M1 of agent/plans/PLAN-family-loop-migrate.md: `rdc repo migrate` moving a grand with its forks in one command, and a family migrate killed half way that a re-run completes. Extent sharing across a push is suite 23d.
const MIB = 1024 * 1024;
const APP_MOVE = 'e2ecli-fam-move';
const APP_KILL = 'e2ecli-fam-kill';
const TAG_A = 'fa';
const TAG_B = 'fb';

test.describe
  .serial('rdc migrate moves a family (CLI-driven) @cli @migrate @landlock', () => {
    test.setTimeout(900_000);

    const s = new CliMigrateSuite([APP_MOVE, APP_KILL]);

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

    test('1. a grand with two forks migrates in one command, placement flips once and sharing holds', async () => {
      const writtenMib = 32;
      const { grand, forks } = await buildFamily(APP_MOVE, '1G', 96, writtenMib);
      expect(await s.placementOf(APP_MOVE)).toBe(M1);

      const beforeMigrate = await s.dataUsedBytes(s.w2);
      const mig = await s.cli.run(['repo', 'migrate', `${APP_MOVE}@${M1}`, '--to', M2, '-y']);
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

    test('2. a migrate killed after the grand cutover leaves the app on the target and a re-run brings its forks', async () => {
      const { grand, forks } = await buildFamily(APP_KILL, '1G', 64, 16);

      // The progress line of the second member means the grand's job finished its cutover; the process dies there.
      const child = s.cli.spawn(['repo', 'migrate', `${APP_KILL}@${M1}`, '--to', M2, '-y']);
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
      // The app goes first and runs on the target already; its old disk is kept, and the forks are still at home.
      expect(await s.placementOf(APP_KILL), 'the app did not move first').toBe(M2);
      expect(await s.keptOn(M1, grand), 'the old disk of the grand is gone').toBeDefined();
      expect(await s.imageExists(s.w2, grand)).toBe(true);

      const rerun = await s.cli.run(['repo', 'migrate', `${APP_KILL}@${M1}`, '--to', M2, '-y']);
      expect(rerun.code, `re-run: ${(rerun.stdout + rerun.stderr).slice(-1000)}`).toBe(0);
      expect(await s.placementOf(APP_KILL)).toBe(M2);
      for (const guid of [grand, ...forks]) {
        expect(await s.imageExists(s.w2, guid), `${guid} missing on machine-12`).toBe(true);
        expect(await s.imageExists(s.w1, guid), `${guid} left on machine-11`).toBe(false);
      }
    });

    test('3. a fork ref still exits 2, refused as a fork ref', async () => {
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
