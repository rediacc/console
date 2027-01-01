/**
 * The private address of a machine, where its router serves the apps that only a private network or a VPN may reach. The machine decides which
 * address it takes, so it is asked before a push changes anything there.
 */

import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import type { MachineConfig } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { askConfirm } from '../../utils/prompt.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { machineConnections } from '../machine/machine-connection.js';
import { acquireRemoteRenet } from '../renet/renet-execution.js';

/** The word in the binary of a renet that serves a private address. One without it takes the field and says nothing. */
const KNOWS = 'renet-knows:private-entry-1';

/** The exit code of the look for that word. sudo, SSH and renet end with other ones. */
const KNOWS_NOT = 97;

/** The answer of `renet proxy configure --check`. */
interface SettingsAnswer {
  /** Why the machine does not take the private address. */
  refused?: string;
  /** What the settings mean on the machine now. */
  says?: string[];
  /** The one that its router has now. */
  private_address_now?: string;
}

interface Asked {
  machineName: string;
  machine: MachineConfig;
  sshPrivateKey: string;
  /** The settings of the push. They need no token here, so none is given. */
  settings: string;
  debug?: boolean;
  /** The push is a part of setting a machine or a cluster up. */
  isSetup: boolean;
}

function readAnswer(stdout: string): SettingsAnswer | undefined {
  try {
    return JSON.parse(stdout) as SettingsAnswer;
  } catch {
    return undefined;
  }
}

/** Ask the renet that the push will run. Undefined when it does not know private addresses. */
async function ask(asked: Asked): Promise<SettingsAnswer | undefined> {
  const { machineName, machine, sshPrivateKey, settings, debug } = asked;
  const config = await configService.getLocalConfig();
  const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
  try {
    const { remotePath } = await acquireRemoteRenet(
      'provision',
      config,
      machine,
      sshPrivateKey,
      { machineName, debug },
      lease.sftp
    );
    const renet = shellQuote(remotePath);
    let stdout = '';
    let stderr = '';
    const code = await lease.sftp.execStreaming(
      `grep -Fqs ${shellQuote(KNOWS)} ${renet} || exit ${KNOWS_NOT}; exec sudo -n ${renet} proxy configure --check`,
      {
        stdin: settings,
        onStdout: (data) => {
          stdout += data.toString();
        },
        onStderr: (data) => {
          stderr += data.toString();
        },
      }
    );
    if (code === KNOWS_NOT) return undefined;
    const answer = code === 0 ? readAnswer(stdout) : undefined;
    if (answer) return answer;
    const reason = stderr.trim() || stdout.trim() || `exit code ${code}`;
    throw failed(t('commands.machine.infra.push.privateNotAsked', { name: machineName, reason }));
  } finally {
    lease.release();
  }
}

/** The config gets the address that the machine has, so that no later push brings the refused one again. */
async function keepWhatItHas(name: string, refused: string, kept: string | undefined) {
  if (refused === kept) return;
  await configService.setMachineInfra(name, { privateAddress: kept });
  outputService.warn(
    kept
      ? t('commands.machine.infra.push.privateKept', { name, refused, kept })
      : t('commands.machine.infra.push.privateLeftOut', { name, refused })
  );
}

/** For a push that ends without a word of the machine about the address: the config keeps it. */
function sayNotInForce(name: string, address: string): void {
  outputService.warn(t('commands.machine.infra.push.privateNotInForce', { name, address }));
}

const failed = (message: string) => new CliExitError(ERROR_CODES.INFRA_FAILED, message);

/**
 * The settings have no private address. When the machine has one the push takes it away: somebody else has set it, or this config has just
 * lost it. With private apps there a person has to say yes. A setup asks nothing, since its question would be about something else.
 */
async function mayTakeAway(
  name: string,
  { private_address_now: address, says = [] }: SettingsAnswer = {},
  isSetup: boolean
): Promise<boolean> {
  if (address) outputService.warn(t('commands.machine.infra.push.privateGoes', { name, address }));
  for (const text of says) outputService.warn(text);
  if (says.length === 0) return true;
  if (isSetup) throw failed(t('commands.machine.infra.push.privateNotTaken', { name }));
  if (await askConfirm(t('commands.machine.infra.push.privateQuestion', { name }))) return true;
  outputService.info(t('commands.machine.infra.push.privateStays', { name }));
  return false;
}

/** The push goes on. When it fails, `onFailure` says what became of the address in the config, and throws on. */
interface Verdict {
  onFailure: (error: unknown) => never;
}

const goOn = (sayMore?: () => void): Verdict => ({
  onFailure: (error) => {
    sayMore?.();
    throw error;
  },
});

/**
 * Pass on what the machine says of the private address in the settings, or of its going. A refusal ends the push in the words of the machine
 * before anything is changed there. That alone changes the config: without an answer it keeps the address, which is said. A renet that does not
 * know private addresses has none to lose, so a push without one goes on there.
 *
 * Resolves undefined when a person has said no to the push.
 */
export async function askAboutPrivateAddress(asked: Asked): Promise<Verdict | undefined> {
  const name = asked.machineName;
  const wanted = asked.machine.infra?.privateAddress;
  let answer: SettingsAnswer | undefined;
  try {
    answer = await ask(asked);
  } catch (error) {
    if (wanted) sayNotInForce(name, wanted);
    throw error;
  }
  if (!wanted) return (await mayTakeAway(name, answer, asked.isSetup)) ? goOn() : undefined;
  if (!answer) {
    sayNotInForce(name, wanted);
    throw failed(t('commands.machine.infra.push.privateNotKnown', { name }));
  }
  const { private_address_now: now, says = [] } = answer;
  if (answer.refused) {
    await keepWhatItHas(name, wanted, now);
    throw failed(answer.refused);
  }
  for (const text of says) outputService.warn(text);
  return goOn(now === wanted ? undefined : () => sayNotInForce(name, wanted));
}
