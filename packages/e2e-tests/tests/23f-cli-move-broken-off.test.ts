import { expect, test } from '@playwright/test';
import { CliMigrateSuite, DS, failureText, M1, M2, M2_IP } from '../src/utils/cliMigrateHarness';

// Suite 23f: a move that breaks off between two real machines. The machine that the app leaves loses its way to the other one, once
// while it copies and twice right after the app is given away. rdc then gives the move up, goes on with it, or takes the app back.
const APP_GIVE_UP = 'e2ecli-cut-abandon';
const APP_GO_ON = 'e2ecli-cut-finish';
const APP_BACK = 'e2ecli-cut-back';
const UNIT = 'e2e-cut-the-way';
const RULE = `OUTPUT -d ${M2_IP} -p tcp -j REJECT --reject-with tcp-reset`;

test.describe
  .serial('a move that broke off @cli @migrate @landlock', () => {
    test.setTimeout(1_200_000);
    const s = new CliMigrateSuite([APP_GIVE_UP, APP_GO_ON, APP_BACK]);

    // Cuts the way from machine-11 to machine-12 as soon as `when` holds there. The unit takes the rule back when it is stopped, and by itself after ten minutes.
    const cutTheWay = async (when: string): Promise<void> => {
      const wait = `until ${when}; do sleep 0.01; done; iptables -I ${RULE}; sleep infinity`;
      const res = await s.w1.executeViaBridge(
        `sudo systemd-run --quiet --collect --unit ${UNIT} --property RuntimeMaxSec=600 --property 'ExecStopPost=-/usr/sbin/iptables -D ${RULE}' bash -c '${wait}'`
      );
      expect(res.code, `cut the way: ${res.stderr}`).toBe(0);
    };

    const isCut = async (): Promise<boolean> =>
      (await s.w1.executeViaBridge(`sudo iptables -C ${RULE}`)).code === 0;

    const openTheWay = async (): Promise<void> => {
      await s.w1.executeViaBridge(`sudo systemctl stop ${UNIT}`);
      expect(await isCut(), 'the way is still cut').toBe(false);
    };

    const seed = async (name: string): Promise<string> => {
      const guid = await s.seedRepo(name, () => '    true');
      await s.writeRandom(s.w1, guid, 'random.bin', 96);
      const wrote = await s.w1.writeFileToRepository(guid, 'marker.txt', `cut-${guid}`, DS);
      expect(wrote.code, wrote.stderr).toBe(0);
      return guid;
    };

    const expectData = async (runner: typeof s.w1, guid: string): Promise<void> => {
      const read = await runner.executeViaBridge(`sudo cat ${DS}/mounts/${guid}/marker.txt`);
      expect(read.stdout, read.stderr).toContain(`cut-${guid}`);
    };

    // What machine-12 has of an app, without three things that may stay: the empty lock file, the receipt of the transfer (the next transfer writes over it), and a transfer that was cut off, which `renet prune` takes after an hour without a change.
    const leftOnTarget = async (guid: string): Promise<string> => {
      const left = await s.w2.executeViaBridge(
        `sudo find ${DS} -maxdepth 4 -name '*${guid}*' ! -name '.lock-${guid}' ! -name '.${guid}.push-*' ! -path '${DS}/.interim/pushes/${guid}'`
      );
      expect(left.code, left.stderr).toBe(0);
      return left.stdout.trim();
    };

    // A move that the source has decided and cannot finish: its disk is set aside, and the copy waits on machine-12 without its name. rdc asks for as long as it lives, so it is ended, and the job on machine-11 comes to its own end.
    const breakOffAfterTheDecision = async (name: string): Promise<string> => {
      const guid = await seed(name);
      await cutTheWay(`test -e ${DS}/.deleted/${guid}/image`);
      const rdc = s.cli.spawn(['repo', 'migrate', `${name}@${M1}`, '--to', M2, '-y']);
      const ended = new Promise<void>((resolve) => rdc.on('close', () => resolve()));
      rdc.stdout?.resume();
      rdc.stderr?.resume();
      try {
        await expect.poll(isCut, { timeout: 240_000, intervals: [1000] }).toBe(true);
      } finally {
        rdc.kill('SIGKILL');
        await ended;
      }
      const lock = `${DS}/repositories/.lock-${guid}`;
      const isFree = async (): Promise<boolean> =>
        (await s.w1.executeViaBridge(`sudo flock -n ${lock} true`)).code === 0;
      await expect.poll(isFree, { timeout: 300_000, intervals: [5000] }).toBe(true);
      expect(await isCut(), 'the way was open before the job had ended').toBe(true);
      await openTheWay();
      expect(await s.imageExists(s.w1, guid), 'the app is not given away').toBe(false);
      expect(await s.imageExists(s.w2, guid), 'the copy has its name already').toBe(false);
      return guid;
    };

    test.beforeAll(async () => {
      await s.setup();
    });

    test.afterAll(async () => {
      await s.w1.executeViaBridge(`sudo systemctl stop ${UNIT}`);
      await s.teardown();
    });

    test('1. repository_move_abandon gives up a move that broke off while it copied', async () => {
      const guid = await seed(APP_GIVE_UP);
      await cutTheWay(`ss -Htn state established dst ${M2_IP} | grep -q . && sleep 6`);
      const migrate = ['repo', 'migrate', `${APP_GIVE_UP}@${M1}`, '--to', M2, '-y'];
      const moved = await s.cli.run([...migrate, '--bwlimit', '4M']);
      const wasCut = await isCut();
      await openTheWay();
      expect(wasCut, 'the way was never cut').toBe(true);
      expect(moved.code, 'the move ended although its way was cut').not.toBe(0);
      expect(await s.placementOf(APP_GIVE_UP)).toBe(M1);

      const given = await s.cli.run([...migrate, '--abandon']);
      expect(given.code, failureText(given, 800)).toBe(0);
      expect(await s.placementOf(APP_GIVE_UP)).toBe(M1);
      expect(await s.imageExists(s.w1, guid), 'the app is not at home').toBe(true);
      expect(await leftOnTarget(guid), 'machine-12 still has something of the move').toBe('');
      const keys = await s.w2.executeViaBridge(
        `grep -c -- '--guid ${guid}' ~/.ssh/authorized_keys`
      );
      expect(keys.stdout.trim(), 'the key of the app stays on machine-12').toBe('0');
      await expectData(s.w1, guid);
    });

    test('2. repository_move_finish and repository_move_confirm go on with a move that was decided', async () => {
      const guid = await breakOffAfterTheDecision(APP_GO_ON);
      const again = await s.cli.run(['repo', 'migrate', `${APP_GO_ON}@${M1}`, '--to', M2, '-y']);
      expect(again.code, failureText(again, 800)).toBe(0);
      expect(await s.placementOf(APP_GO_ON)).toBe(M2);
      expect(await s.imageExists(s.w2, guid), 'the copy did not get its name').toBe(true);
      await expectData(s.w2, guid);
      // The week of the old disk begins with the word that the app runs on machine-12.
      const kept = await s.keptOn(M1, guid);
      expect(kept?.movedTo).toBeTruthy();
      expect(Date.parse(kept?.until ?? '')).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
    });

    test('3. repository_arriving_drop takes the waiting copy away before the app comes back', async () => {
      const guid = await breakOffAfterTheDecision(APP_BACK);
      const back = await s.cli.run(['repo', 'undelete', `${APP_BACK}@${M1}`, '-y']);
      expect(back.code, failureText(back, 800)).toBe(0);
      expect(await s.placementOf(APP_BACK)).toBe(M1);
      expect(await s.repoPresentOnBridge(s.w1, APP_BACK)).toBe(true);
      expect(await s.imageExists(s.w1, guid), 'the app is not back').toBe(true);
      expect(await leftOnTarget(guid), 'a copy still waits on machine-12').toBe('');
      const up = await s.cli.run(['repo', 'up', `${APP_BACK}@${M1}`]);
      expect(up.code, failureText(up, 600)).toBe(0);
      await expectData(s.w1, guid);
    });
  });
