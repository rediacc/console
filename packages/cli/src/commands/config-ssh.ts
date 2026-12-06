import { createHash } from 'node:crypto';
import type { Command } from 'commander';
import ssh2 from 'ssh2';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import type { OutputFormat } from '../types/index.js';
import { handleError, ValidationError } from '../utils/errors.js';

const PUBLIC_KEY_UNAVAILABLE = 'unavailable';

interface PublicKeyInfo {
  publicKey: string;
  fingerprint: string;
}

/** OpenSSH-style SHA256 fingerprint of a public key blob (unpadded base64). */
function fingerprintOf(blob: Buffer): string {
  return `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`;
}

const PUBLIC_KEY_TYPES = new Set([
  'ssh-ed25519',
  'ssh-rsa',
  'ssh-dss',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
  'sk-ssh-ed25519@openssh.com',
  'sk-ecdsa-sha2-nistp256@openssh.com',
]);

/** The blob of a stored line only when it is a single OpenSSH public-key line: known type, strict base64 body whose embedded type string matches. */
function storedPublicBlob(stored: string): { blob: Buffer } | undefined {
  if (/PRIVATE KEY|[\r\n]/.test(stored)) return undefined;
  const [type, b64] = stored.split(/\s+/);
  if (!type || !b64 || !PUBLIC_KEY_TYPES.has(type)) return undefined;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) return undefined;
  const blob = Buffer.from(b64, 'base64');
  if (blob.length < 4) return undefined;
  const len = blob.readUInt32BE(0);
  if (len !== type.length || blob.subarray(4, 4 + len).toString('latin1') !== type)
    return undefined;
  return { blob };
}

/** The public half to print: the stored line when it is a valid public key, else derived in-process from the private key, else `unavailable`. Never returns private material. */
function publicKeyInfo(privateKey: string, storedPublicKey: string | undefined): PublicKeyInfo {
  const unavailable = { publicKey: PUBLIC_KEY_UNAVAILABLE, fingerprint: PUBLIC_KEY_UNAVAILABLE };
  try {
    const stored = storedPublicKey?.trim();
    const hit = stored ? storedPublicBlob(stored) : undefined;
    if (stored && hit) return { publicKey: stored, fingerprint: fingerprintOf(hit.blob) };
    const parsed = ssh2.utils.parseKey(privateKey);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    if (first === undefined || first instanceof Error) return unavailable;
    const blob = first.getPublicSSH();
    return {
      publicKey: `${first.type} ${blob.toString('base64')}`,
      fingerprint: fingerprintOf(blob),
    };
  } catch {
    return unavailable;
  }
}

/**
 * SSH key management. In v2, SSH always persists as inline content under
 * `config.credentials.ssh`. Path-only storage is no longer supported ,
 * `--key <path>` reads the file and inlines the content on save.
 */
export function registerSSHCommands(config: Command, program: Command): void {
  const ssh = config.command('ssh').description(t('commands.config.ssh.description'));

  ssh
    .command('set')
    .summary(t('commands.config.ssh.set.descriptionShort'))
    .description(t('commands.config.ssh.set.description'))
    .requiredOption('--key <path>', t('commands.config.ssh.set.optionKey'))
    .option('--embed', t('commands.config.ssh.set.optionEmbed'))
    .action(async (options) => {
      try {
        const keyPath: string = options.key;
        const { readSSHKey, readOptionalSSHKey } = await import(
          '../services/renet/renet-execution.js'
        );

        let privateKey: string;
        try {
          privateKey = await readSSHKey(keyPath);
        } catch {
          throw new ValidationError(t('commands.config.ssh.set.keyNotFound', { path: keyPath }));
        }

        const { isValidSSHKey } = await import('../remote/ssh/index.js');
        if (!isValidSSHKey(privateKey)) {
          throw new ValidationError(t('commands.config.ssh.set.invalidKey'));
        }

        const publicKey = (await readOptionalSSHKey(`${keyPath}.pub`)).trim() || undefined;

        const state = await configService.getResourceState();
        await state.setSSH({
          privateKey: privateKey.trim(),
          publicKey,
        });

        outputService.success(t('commands.config.ssh.set.success'));
      } catch (error) {
        handleError(error);
      }
    });

  ssh
    .command('show')
    .summary(t('commands.config.ssh.show.descriptionShort'))
    .description(t('commands.config.ssh.show.description'))
    .action(async () => {
      try {
        const cfg = await configService.getCurrent();
        const format = program.opts().output as OutputFormat;

        let hasEmbedded = false;
        let info: PublicKeyInfo | undefined;
        if (cfg) {
          try {
            const state = await configService.getResourceState();
            const sshCreds = state.getSSH();
            hasEmbedded = sshCreds?.privateKey != null;
            if (sshCreds?.privateKey) {
              info = publicKeyInfo(sshCreds.privateKey, sshCreds.publicKey);
            }
          } catch {
            // No resource state, or the key could not be read: an embedded key is reported, never silently dropped.
            if (hasEmbedded) {
              info = { publicKey: PUBLIC_KEY_UNAVAILABLE, fingerprint: PUBLIC_KEY_UNAVAILABLE };
            }
          }
        }

        // "No key" is an answer, not an absence of one: table mode gets the hint, every machine-readable format gets the same envelope shape as a hit.
        if (!hasEmbedded && format === 'table') {
          outputService.info(t('commands.config.ssh.show.noKey'));
          return;
        }

        outputService.print({ embedded: hasEmbedded ? 'yes' : 'no', ...info }, format);
      } catch (error) {
        handleError(error);
      }
    });

  ssh
    .command('remove')
    .summary(t('commands.config.ssh.remove.descriptionShort'))
    .description(t('commands.config.ssh.remove.description'))
    .action(async () => {
      try {
        const cfg = await configService.getCurrent();
        if (!cfg) {
          outputService.info(t('commands.config.ssh.remove.noKey'));
          return;
        }

        let hasEmbedded = false;
        try {
          const state = await configService.getResourceState();
          hasEmbedded = state.getSSH()?.privateKey != null;
        } catch {
          // No resource state available
        }

        if (!hasEmbedded) {
          outputService.info(t('commands.config.ssh.remove.noKey'));
          return;
        }

        const state = await configService.getResourceState();
        await state.setSSH({ privateKey: '', publicKey: undefined });

        outputService.success(t('commands.config.ssh.remove.success'));
      } catch (error) {
        handleError(error);
      }
    });
}
