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

/** The public half to print: the stored line when present, else derived in-process from the private key. Never returns private material. */
function publicKeyInfo(privateKey: string, storedPublicKey: string | undefined): PublicKeyInfo {
  const stored = storedPublicKey?.trim();
  if (stored) {
    const [type, b64] = stored.split(/\s+/);
    if (type && b64) {
      return { publicKey: stored, fingerprint: fingerprintOf(Buffer.from(b64, 'base64')) };
    }
  }
  const parsed = ssh2.utils.parseKey(privateKey);
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (first === undefined || first instanceof Error) {
    return { publicKey: PUBLIC_KEY_UNAVAILABLE, fingerprint: PUBLIC_KEY_UNAVAILABLE };
  }
  const blob = first.getPublicSSH();
  return {
    publicKey: `${first.type} ${blob.toString('base64')}`,
    fingerprint: fingerprintOf(blob),
  };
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
            // No resource state available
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
