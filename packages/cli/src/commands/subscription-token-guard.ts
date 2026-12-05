/**
 * The shared guard of the subscription verbs: the diagnostic for a sign-in that is not ready and the
 * check that its team matches the active config. Held apart from subscription-actions.ts so a command
 * that only talks to the account server (auth, notices) does not inherit that module's machine imports
 * (review 88be233f.1).
 */

import { t } from '../i18n/index.js';
import {
  getSubscriptionScopeMismatch,
  getSubscriptionServerUrl,
  type SubscriptionTokenState,
} from '../services/account/subscription-auth.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { ValidationError } from '../utils/errors.js';

type UnreadyTokenState = Exclude<SubscriptionTokenState, { kind: 'ready' }>;

/**
 * Each non-ready token kind's diagnostic: prints the kind's context line and returns the kind's message. The Record is keyed by every non-ready kind, so a new SubscriptionTokenState kind fails tsc here until it has its own entry.
 */
const UNREADY_TOKEN_DIAGNOSTICS: Record<UnreadyTokenState['kind'], () => string> = {
  missing: () => {
    outputService.info(
      t('commands.plan.status.serverWouldUse', { server: getSubscriptionServerUrl() })
    );
    return t('errors.subscription.notLoggedIn');
  },
};

/**
 * The one diagnostic for a token that is not ready, which a failing verb throws and the best-effort activation section prints (review 8b3374e0.1: the status verb had bypassed it, so every non-ready kind read as "not logged in").
 * A kind with no entry is a programming error, never reported as "not logged in".
 */
export function unreadyTokenDiagnostic(tokenState: UnreadyTokenState): string {
  const diagnostic = Object.hasOwn(UNREADY_TOKEN_DIAGNOSTICS, tokenState.kind)
    ? UNREADY_TOKEN_DIAGNOSTICS[tokenState.kind]
    : undefined;
  if (!diagnostic) {
    throw new Error(`Unhandled subscription token state: ${JSON.stringify(tokenState)}`);
  }
  return diagnostic();
}

export async function assertSubscriptionScopeMatchesConfig(tokenState: {
  teamName?: string;
}): Promise<void> {
  const configTeamName = await configService.getTeam();
  const mismatch = getSubscriptionScopeMismatch(tokenState, configTeamName);
  if (mismatch) {
    throw new ValidationError(mismatch);
  }
}
