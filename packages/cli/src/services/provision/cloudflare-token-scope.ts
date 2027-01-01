/**
 * A new Cloudflare token is looked at before it is saved (PLAN-chat-app-installs.md R4): it is to see the one domain it is
 * for. In a chat or another served command more than one is refused. A person at their own terminal hears it as a warning,
 * since a token that works for them today must not stop to.
 */
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import { currentExecutorPrincipal } from '../account/executor-principal.js';
import { outputService } from '../core/output.js';
import { CloudflareDnsClient, isRefusal } from './cloudflare-dns.js';

/** The sentence that says what is wrong with the token; undefined when it sees one domain. */
async function problemOf(token: string): Promise<string | undefined> {
  try {
    const seen = await new CloudflareDnsClient(token).zonesSeen();
    if (seen === 'one') return undefined;
    return seen === 'none'
      ? t('commands.machine.infra.set.cfToken.none')
      : t('commands.machine.infra.set.cfToken.several');
  } catch (error) {
    const { message } = error as Error;
    return isRefusal(error)
      ? t('commands.machine.infra.set.cfToken.refused', { message })
      : t('commands.machine.infra.set.cfToken.notAsked', { message });
  }
}

/** Refuses a token that sees no domain or more than one, or that nobody could ask about; at a terminal it only says so. */
export async function checkTokenScope(token: string): Promise<void> {
  const problem = await problemOf(token);
  if (!problem) return;
  if (currentExecutorPrincipal()) throw new ValidationError(problem);
  outputService.warn(problem);
}
