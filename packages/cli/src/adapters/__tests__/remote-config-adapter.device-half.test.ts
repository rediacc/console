/**
 * The ungated read path (`deriveCek` -> `unwrapDeviceCek`) reads the keyring slot with no PRF join. With a split
 * enrollment the slot holds only the device half, so that path must not open the gated key: the keyring half alone
 * fails the unwrap (RemoteStaleSlotError), and only device+PRF opens it. Crypto is real.
 */
import {
  cekWrap,
  deriveWrappingKey,
  generateCek,
  generateServerSecret,
  randomBytes,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { describe, expect, it } from 'vitest';
import { RemoteStaleSlotError } from '../remote-config-errors.js';
import { unwrapDeviceCek } from '../remote-config-support.js';

async function fixture() {
  const device = randomBytes(32);
  const prf = randomBytes(32);
  const serverSecret = generateServerSecret();
  const cek = await generateCek();
  const joined = new Uint8Array(64);
  joined.set(device, 0);
  joined.set(prf, 32);
  const gatedWrappedCek = await cekWrap(cek, await deriveWrappingKey(joined, serverSecret));
  return { device, joined, serverSecret, gatedWrappedCek };
}

describe('ungated unwrap of a split-enrolled slot', () => {
  it('the keyring device half alone does not open the gated key', async () => {
    const f = await fixture();
    await expect(
      unwrapDeviceCek(toBase64(f.device), f.serverSecret, f.gatedWrappedCek, 'cfg')
    ).rejects.toBeInstanceOf(RemoteStaleSlotError);
  });

  it('control: the joined device and PRF halves open it', async () => {
    const f = await fixture();
    await expect(
      unwrapDeviceCek(toBase64(f.joined), f.serverSecret, f.gatedWrappedCek, 'cfg')
    ).resolves.toBeDefined();
  });
});
