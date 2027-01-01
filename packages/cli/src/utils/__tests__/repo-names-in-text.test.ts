/** A GUID of a repository reads as its name in prose, and stays in whatever is typed on the machine or opened there. */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { withRepoNames } from '../repo-names-in-text.js';

const APP = 'ba7bb281-9eca-47b0-8997-8bcf39cd1e29';
const STRANGER = 'a026a459-b9bc-4ccc-a50f-71b5e2c616a3';

const named = (text: string) =>
  withRepoNames(
    text,
    (guid) => (guid === APP ? 'shop' : undefined),
    (guid) => `${guid} (unknown)`
  );

describe('a sentence of the machine', () => {
  it('about a resize that was cut off', () => {
    const text = (id: string) =>
      `${id} does not run: its last start failed (${id} is not started and not copied: a resize that began at 2026-12-26T21:12:31Z was cut off, and its disk can be half changed. The disk from before the resize is whole at ${WK_DATASTORE_PATH}/.snapshots/${APP}-resize. Nothing was written to the app since. To put it back, run on the machine: sudo renet repository resize --undo --name ${APP} --datastore '${WK_DATASTORE_PATH}')`;
    expect(named(text(APP))).toBe(text('shop'));
  });

  it('about a merge of an app that the config does not know', () => {
    const text = `A merge that did not finish left the image from before it at ${WK_DATASTORE_PATH}/repositories/${STRANGER}.merge-backup. To go back to it, run on the machine: sudo renet repository merge-backup --restore --name ${STRANGER} --datastore '${WK_DATASTORE_PATH}'`;
    expect(named(text)).toBe(text);
  });

  it('that goes on after a command', () => {
    expect(
      named(
        `Run: sudo renet repository up --name ${APP}. Because of it these had no backup: ${APP}, ${STRANGER}`
      )
    ).toBe(
      `Run: sudo renet repository up --name ${APP}. Because of it these had no backup: shop, ${STRANGER} (unknown)`
    );
  });
});

describe('a GUID in prose has the name', () => {
  it.each([
    [`Repository ${APP}: a copy is put aside`, 'Repository shop: a copy is put aside'],
    [`no backup of ${APP}.`, 'no backup of shop.'],
    [`no backup of "${APP}"`, 'no backup of "shop"'],
    [
      `no backup was made of: ${APP} (${APP} is busy)`,
      'no backup was made of: shop (shop is busy)',
    ],
    [`${APP.toUpperCase()}, ${APP}`, 'shop, shop'],
    [
      `renet on m1 is too old to say whether ${APP} runs`,
      'renet on m1 is too old to say whether shop runs',
    ],
    [`(rdc machine status m1) shows ${APP}`, '(rdc machine status m1) shows shop'],
    [`${STRANGER} is down`, `${STRANGER} (unknown) is down`],
  ])('%s', (text, wanted) => expect(named(text)).toBe(wanted));
});

describe('a GUID that is typed or opened stays', () => {
  it.each([
    `rdc repo undelete ${APP}@m1`,
    `Run: rdc repo delete ${APP}@m1`,
    `rdc repo promote ${APP}`,
    `rdc repo admin orphan adopt ${APP}@m1`,
    `{"guid": "${APP}"}`,
    `${WK_DATASTORE_PATH}/repositories/${APP}`,
    `${WK_DATASTORE_PATH}/mounts/${APP}/Rediaccfile`,
    `${APP}.merge-backup`,
    `rediacc-app-${APP}.service`,
    `with --name ${APP}`,
    `with --name=${APP}`,
    `with --name "${APP}"`,
    `renet repository up ${APP}`,
    `sudo renet repository up --password-stdin ${APP} --datastore ${WK_DATASTORE_PATH}`,
    `sudo ls ${APP}`,
    `rdc term connect m1 -c 'sudo renet repository up --name ${APP}'`,
    `rdc term connect m1 -c 'cat ${APP}'`,
  ])('%s', (text) => expect(named(text)).toBe(text));
});

describe('a command of rdc takes the name', () => {
  it.each([
    [`This starts it: rdc repo up ${APP}`, 'This starts it: rdc repo up shop'],
    [`rdc repo up ${APP}@m1`, 'rdc repo up shop@m1'],
    [`rdc backup restore --name ${APP}`, 'rdc backup restore --name shop'],
  ])('%s', (text, wanted) => expect(named(text)).toBe(wanted));

  it('and the bare GUID when there is none', () => {
    expect(named(`rdc repo up ${STRANGER}`)).toBe(`rdc repo up ${STRANGER}`);
  });
});
