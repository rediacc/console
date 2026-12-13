/**
 * Consent on pushing a stored own SSH key (PLAN-machine-access-approvals MA12, ruling R9).
 *
 * A config that holds `credentials.ssh.privateKey` keeps the key in the synced copy: it is
 * long-lived, every member who can open the config can read it, and it is not revoked when a
 * member leaves. A push that sends that key to the store stops with the warning first. A terminal
 * confirms; any other run (an agent, a script, `--yes`, a closed stdin) needs the one fixed flag
 * `--allow-stored-key` (or `RDC_ALLOW_STORED_KEY=1`), and otherwise exits with
 * EXIT_CODES.INVALID_ARGUMENTS, no prompt shown and nothing written. `--yes` is deliberately not
 * consulted, as it is not for the terms acceptance.
 *
 * Only a key the store does not already hold is gated: a push whose key equals the base's carries
 * no new exposure, so a config that already stores its key is not asked on every edit.
 */

import { EXIT_CODES, type RdcConfig } from '../../types/index.js';
import { writeStderr } from '../core/request-context.js';

/** The fixed flag an unattended push needs to send a stored own SSH key. */
export const ALLOW_STORED_KEY_FLAG = '--allow-stored-key';

/** Stable first words of the refusal, for scripts that match on it. */
export const STORED_KEY_REFUSAL_CODE = 'STORED_KEY_CONSENT_REQUIRED';

/** The exit code of a refused push. */
export const STORED_KEY_EXIT_CODE = EXIT_CODES.INVALID_ARGUMENTS;

export const STORED_KEY_WARNING =
  'This config holds a stored SSH private key (credentials.ssh.privateKey). Pushing it puts the key in the synced copy: it is long-lived, every member who can open the config can read it, and it is not revoked when a member leaves.';

let allowFlag = false;

/** Record the global `--allow-stored-key` option. */
export function setAllowStoredKeyFlag(value: boolean): void {
  allowFlag = value;
}

function allowed(): boolean {
  return allowFlag || process.env.RDC_ALLOW_STORED_KEY === '1';
}

function storedKey(config: RdcConfig | undefined): string | undefined {
  const key = config?.credentials?.ssh?.privateKey;
  return typeof key === 'string' && key.length > 0 ? key : undefined;
}

async function isInteractiveHuman(): Promise<boolean> {
  // Lazy: the agent guard stays out of this module's import graph, which resource-state loads.
  const { isAgentEnvironment } = await import('../../utils/agent-guard.js');
  return (
    process.stdin.isTTY === true &&
    process.stdout.isTTY === true &&
    !isAgentEnvironment() &&
    process.env.REDIACC_YES !== '1'
  );
}

/**
 * Throw (before anything is sent) when `merged` would put a stored SSH key into the store that
 * `base` does not already hold, unless the flag allows it or a terminal confirms.
 */
export async function assertStoredKeyConsent(
  merged: RdcConfig,
  base: RdcConfig | undefined
): Promise<void> {
  const key = storedKey(merged);
  if (key === undefined || key === storedKey(base)) return;
  if (allowed()) {
    writeStderr(`Warning: ${STORED_KEY_WARNING}\n`);
    return;
  }
  // Imported lazily: errors.js and prompt.js pull the config storage, which resource-state must not load at import time.
  const { ValidationError } = await import('../../utils/errors.js');
  if (await isInteractiveHuman()) {
    const { askConfirm } = await import('../../utils/prompt.js');
    const { t } = await import('../../i18n/index.js');
    writeStderr(`Warning: ${STORED_KEY_WARNING}\n`);
    if (await askConfirm(t('commands.config.storedKeyPushPrompt'), false)) return;
    throw new ValidationError(`${STORED_KEY_REFUSAL_CODE}: push declined, nothing was written.`);
  }
  throw new ValidationError(
    `${STORED_KEY_REFUSAL_CODE}: ${STORED_KEY_WARNING} A run without a terminal needs ${ALLOW_STORED_KEY_FLAG} (or RDC_ALLOW_STORED_KEY=1); nothing was written.`
  );
}
