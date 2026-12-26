/**
 * `rdc auth status`: who this device is signed in as, against which account server, with which token.
 * Local only: it reads the token file (or REDIACC_TOKEN) and the active config, and never calls the
 * server, so it answers offline. The plan and its licences are `rdc plan status`.
 */
import { t } from '../i18n/index.js';
import {
  getSubscriptionTokenFile,
  getSubscriptionTokenState,
  loadEnvSubscriptionToken,
} from '../services/account/subscription-auth.js';
import { getEffectiveConfigName } from '../services/config/config-name.js';
import { outputService } from '../services/core/output.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import {
  assertSubscriptionScopeMatchesConfig,
  unreadyTokenDiagnostic,
} from './subscription-token-guard.js';

/** The first and last four characters of a token, never the whole of it. */
export function tokenPreview(token: string): string {
  if (token.length <= 12) return '*'.repeat(token.length);
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

export interface AuthStatusView {
  config: string;
  server: string;
  organization: string | null;
  team: string | null;
  subscriptionId: string | null;
  token: { source: 'environment' | 'file'; location: string; preview: string };
}

/** The identity, server and token of this device's sign-in; throws the not-signed-in diagnostic when there is none. */
export async function readAuthStatus(): Promise<AuthStatusView> {
  const state = getSubscriptionTokenState();
  if (state.kind !== 'ready') throw new ValidationError(unreadyTokenDiagnostic(state));
  await assertSubscriptionScopeMatchesConfig(state.token);
  const fromEnv = loadEnvSubscriptionToken() !== null;
  return {
    config: getEffectiveConfigName(),
    server: state.serverUrl,
    organization: state.token.orgName ?? null,
    team: state.token.teamName ?? null,
    subscriptionId: state.token.subscriptionId ?? null,
    token: {
      source: fromEnv ? 'environment' : 'file',
      location: fromEnv ? 'REDIACC_TOKEN' : getSubscriptionTokenFile(),
      preview: tokenPreview(state.token.token),
    },
  };
}

export async function executeAuthStatus(): Promise<void> {
  const view = await readAuthStatus();
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print(view, format);
    return;
  }
  const none = t('commands.auth.status.none');
  outputService.report(t('commands.auth.status.config', { config: view.config }));
  outputService.report(t('commands.auth.status.server', { server: view.server }));
  outputService.report(
    t('commands.auth.status.organization', { organization: view.organization ?? none })
  );
  outputService.report(t('commands.auth.status.team', { team: view.team ?? none }));
  outputService.report(
    t('commands.auth.status.subscription', { subscription: view.subscriptionId ?? none })
  );
  outputService.report(
    t(
      view.token.source === 'environment'
        ? 'commands.auth.status.tokenFromEnv'
        : 'commands.auth.status.tokenFromFile',
      { preview: view.token.preview, location: view.token.location }
    )
  );
}
