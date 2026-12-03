import { describe, expect, it } from 'vitest';
import { generateAesKey, importAesKey } from '../aes.js';
import {
  CONFIG_NAME_MAX_LENGTH,
  ConfigLabelError,
  configNameBlind,
  normaliseConfigName,
  openConfigLabel,
  sealConfigLabel,
} from '../config-label.js';
import { HKDF_INFO } from '../constants.js';

const binding = { storeId: 'store-1', configId: 'config-1', teamId: 'team-1' };

/** CEK bytes 0..31 and 1..32: fixed inputs for the golden vectors. */
const cekA = () => importAesKey(Uint8Array.from({ length: 32 }, (_, i) => i));
const cekB = () => importAesKey(Uint8Array.from({ length: 32 }, (_, i) => i + 1));

const GOLDEN = {
  blindTeam1: 'to2VfuaffSK5JXX2CFZmeMVuP_CcJMrzQZgEbPH5-u4',
  blindOrg: '9v4FlXxORhjTdhC2xzzdfo5wwuqWzFtdGKPo9YhaIaU',
  blindCekB: 'NtRhTw7KeZCYMGPcjGwtYAuWG1NStJ3eeYT0g1SVXHY',
};

async function expectIntegrity(promise: Promise<unknown>): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code: 'label_integrity' });
}

describe('config label crypto', () => {
  it('pins the two HKDF infos', () => {
    expect(HKDF_INFO.CONFIG_LABEL).toBe('rediacc-config-label-v1');
    expect(HKDF_INFO.CONFIG_NAME_BLIND).toBe('rediacc-config-name-blind-v1');
  });

  it('round-trips the display form with its case kept', async () => {
    const cek = await generateAesKey();
    const sealed = await sealConfigLabel(cek, binding, 'Prod EU');
    await expect(openConfigLabel(cek, binding, sealed)).resolves.toBe('Prod EU');
  });

  it('does not open under another configId, teamId or storeId', async () => {
    const cek = await generateAesKey();
    const sealed = await sealConfigLabel(cek, binding, 'Prod EU');
    await expectIntegrity(openConfigLabel(cek, { ...binding, configId: 'config-2' }, sealed));
    await expectIntegrity(openConfigLabel(cek, { ...binding, teamId: 'team-2' }, sealed));
    await expectIntegrity(openConfigLabel(cek, { ...binding, teamId: null }, sealed));
    await expectIntegrity(openConfigLabel(cek, { ...binding, storeId: 'store-2' }, sealed));
  });

  it('does not open under another CEK', async () => {
    const sealed = await sealConfigLabel(await cekA(), binding, 'Prod EU');
    await expectIntegrity(openConfigLabel(await cekB(), binding, sealed));
  });

  it('gives one blind to " Prod  EU" and "prod eu"', async () => {
    const cek = await cekA();
    const a = await configNameBlind(cek, 'team-1', ' Prod  EU');
    const b = await configNameBlind(cek, 'team-1', 'prod eu');
    expect(a).toBe(b);
    expect(normaliseConfigName(' Prod  EU')).toBe('prod eu');
  });

  it('folds compatibility forms through NFKC', async () => {
    expect(normaliseConfigName('ＰＲＯＤ')).toBe('prod');
  });

  it('folds the German sharp s and the final sigma like full case folding', () => {
    expect(normaliseConfigName('Straße')).toBe(normaliseConfigName('STRASSE'));
    expect(normaliseConfigName('ẞ')).toBe('ss');
    expect(normaliseConfigName('ΟΔΟΣ')).toBe(normaliseConfigName('οδος'));
    // control: names that differ stay different
    expect(normaliseConfigName('Strase')).not.toBe(normaliseConfigName('STRASSE'));
  });


  it('gives one name in two teams two blinds', async () => {
    const cek = await cekA();
    const a = await configNameBlind(cek, 'team-1', 'prod eu');
    const b = await configNameBlind(cek, 'team-2', 'prod eu');
    const org = await configNameBlind(cek, null, 'prod eu');
    expect(new Set([a, b, org]).size).toBe(3);
  });

  it('refuses an empty name and a 65-character name, accepts 64', async () => {
    const cek = await cekA();
    expect(normaliseConfigName('x'.repeat(CONFIG_NAME_MAX_LENGTH))).toHaveLength(64);
    await expect(configNameBlind(cek, 'team-1', 'x'.repeat(65))).rejects.toBeInstanceOf(
      ConfigLabelError
    );
    await expect(sealConfigLabel(cek, binding, 'x'.repeat(65))).rejects.toMatchObject({
      code: 'name_invalid',
    });
    await expect(sealConfigLabel(cek, binding, '   ')).rejects.toMatchObject({
      code: 'name_invalid',
    });
  });

  it('changes both keys when the CEK changes', async () => {
    const [a, b] = [await cekA(), await cekB()];
    expect(await configNameBlind(a, 'team-1', 'prod eu')).not.toBe(
      await configNameBlind(b, 'team-1', 'prod eu')
    );
    const sealed = await sealConfigLabel(a, binding, 'Prod EU');
    await expectIntegrity(openConfigLabel(b, binding, sealed));
  });

  it('matches the golden blinds', async () => {
    expect(await configNameBlind(await cekA(), 'team-1', 'Prod EU')).toBe(GOLDEN.blindTeam1);
    expect(await configNameBlind(await cekA(), null, 'Prod EU')).toBe(GOLDEN.blindOrg);
    expect(await configNameBlind(await cekB(), 'team-1', 'Prod EU')).toBe(GOLDEN.blindCekB);
  });
});
