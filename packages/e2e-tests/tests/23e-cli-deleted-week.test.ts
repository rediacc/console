import { expect, test } from '@playwright/test';
import { CliMigrateSuite, DS, failureText, imagePath, M1 } from '../src/utils/cliMigrateHarness';

// Suite 23e: a deleted original is kept for at least seven days, against a real machine and through the built rdc. rdc sends
// repository_delete_keep (the delete), repository_deleted_list (what is kept), repository_undelete (the way back) and
// repository_delete_end (the end at once). repository_delete_check is asked on the machine itself, since no command of rdc sends
// it on this way.
const APP = 'e2ecli-week';
const DAY = 24 * 3600 * 1000;

test.describe
  .serial('a deleted original is kept and comes back @cli @migrate @landlock', () => {
    test.setTimeout(900_000);
    const s = new CliMigrateSuite([APP]);
    let guid = '';
    let marker = '';

    const present = async (path: string): Promise<boolean> =>
      (await s.w1.executeViaBridge(`sudo test -e ${path}`)).code === 0;

    // The question of repository_delete_check, as renet builds it (private/renet/pkg/functions/commands/repository.go).
    const check = () =>
      s.w1.executeViaBridge(`sudo renet repository delete-check --name ${guid} --datastore ${DS}`);

    test.beforeAll(async () => {
      await s.setup();
    });

    test.afterAll(async () => {
      await s.teardown();
    });

    test('1. an app with data is there', async () => {
      guid = await s.seedRepo(APP, () => '    true');
      marker = `week-${guid}`;
      const wrote = await s.w1.writeFileToRepository(guid, 'marker.txt', marker, DS);
      expect(wrote.code, wrote.stderr).toBe(0);
      expect(await s.keptOn(M1, guid), 'kept before any delete').toBeUndefined();
    });

    test('2. repository_delete_check says that the machine can keep it, and changes nothing', async () => {
      const asked = await check();
      expect(asked.code, `${asked.stdout}${asked.stderr}`).toBe(0);
      expect(await present(imagePath(guid)), 'the question moved the disk').toBe(true);
      expect(await s.keptOn(M1, guid), 'the question set the disk aside').toBeUndefined();
    });

    test('3. repository_delete_keep takes the app away, and repository_deleted_list has its disk for seven days', async () => {
      const before = Date.now();
      const gone = await s.cli.run(['repo', 'delete', `${APP}@${M1}`, '-y']);
      expect(gone.code, failureText(gone, 600)).toBe(0);
      expect(await s.repoPresentOnBridge(s.w1, APP), 'the machine still lists the app').toBe(false);
      expect(await present(imagePath(guid)), 'the disk still lies among the apps').toBe(false);

      const kept = await s.keptOn(M1, guid);
      expect(kept, 'the machine keeps nothing').toBeDefined();
      expect(kept!.movedTo).toBeNull();
      expect(Date.parse(kept!.until!) - before).toBeGreaterThanOrEqual(7 * DAY - 60_000);
    });

    test('4. repository_undelete brings it back stopped, with its GUID and its data', async () => {
      const back = await s.cli.run(['repo', 'undelete', `${APP}@${M1}`, '-y']);
      expect(back.code, failureText(back, 600)).toBe(0);
      expect(await s.guidOf(APP)).toBe(guid);
      expect(await present(imagePath(guid)), 'the disk is not back').toBe(true);
      expect(await s.keptOn(M1, guid), 'the machine still counts it as deleted').toBeUndefined();

      const up = await s.cli.run(['repo', 'up', `${APP}@${M1}`]);
      expect(up.code, failureText(up, 600)).toBe(0);
      const read = await s.w1.executeViaBridge(`sudo cat ${DS}/mounts/${guid}/marker.txt`);
      expect(read.stdout.trim(), read.stderr).toContain(marker);
    });

    test('5. repository_delete_end ends a week that runs, and nothing comes back after it', async () => {
      const gone = await s.cli.run(['repo', 'delete', `${APP}@${M1}`, '-y']);
      expect(gone.code, failureText(gone, 600)).toBe(0);
      expect(await s.keptOn(M1, guid), 'the second delete kept nothing').toBeDefined();

      const end = await s.cli.run(['repo', 'delete', `${APP}@${M1}`, '--now', '-y']);
      expect(end.code, failureText(end, 600)).toBe(0);
      expect(await s.keptOn(M1, guid), 'the week was not ended').toBeUndefined();
      // The empty lock file stays by design: `renet prune` takes it once nobody holds it.
      const left = await s.w1.executeViaBridge(
        `sudo find ${DS} -maxdepth 4 -name '*${guid}*' ! -name '.lock-${guid}'`
      );
      expect(left.code, left.stderr).toBe(0);
      expect(left.stdout.trim(), 'something of the app is left').toBe('');

      const asked = await check();
      expect(asked.code, 'the machine would still delete it').not.toBe(0);
      expect(`${asked.stdout}${asked.stderr}`).toContain('"code":"not_found"');

      const back = await s.cli.run(['repo', 'undelete', `${APP}@${M1}`, '-y']);
      expect(back.code, 'an ended app came back').not.toBe(0);
    });
  });
