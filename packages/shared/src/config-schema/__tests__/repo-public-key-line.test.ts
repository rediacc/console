/** The public key of an app is one line. A second one would be a line of its own in the authorized_keys of a machine. */
import { expect, it } from 'vitest';
import { createEmptyRdcConfig, RdcConfigSchema } from '../schemas.js';

const KEY = `ssh-ed25519 ${'A'.repeat(68)}`;
const read = (sshPublicKey: string) =>
  RdcConfigSchema.safeParse({
    ...createEmptyRdcConfig(),
    resources: {
      repositories: {
        shop: {
          grand: 'latest',
          tags: {
            latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111', sshPublicKey },
          },
        },
      },
    },
  });

it.each([KEY, `${KEY} rediacc-repo-key`, `${KEY} two words\n`])('%j is one line', (key) => {
  expect(read(key).error).toBeUndefined();
});

it.each([`${KEY}\n${KEY}`, `${KEY} me\r\n${KEY}`, `\n${KEY}`, `${KEY}\r${KEY}`])(
  '%j is refused',
  (key) => {
    expect(read(key).error?.message).toMatch(/sshPublicKey must be one line/);
  }
);
