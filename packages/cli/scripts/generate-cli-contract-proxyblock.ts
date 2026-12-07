import { GENERIC_PROXY_BLOCKED, PROXY_EXCLUSIONS } from './lib/contract-curation.js';

/** `repo sync upload` -> `commands.proxyBlocked.repoSyncUpload`; `-` splits words too. */
function proxyBlockedKeyFor(pathKey: string): string {
  const words = pathKey.split(/[\s-]+/).filter(Boolean);
  const camel = words
    .map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('');
  return `commands.proxyBlocked.${camel}`;
}

/** Why a command that reaches a machine still cannot be proxied, with the i18n key of that text. */
export function proxyBlockedReason(
  pathKey: string,
  plane: string,
  interactive: boolean
): { text: string; key: string } | undefined {
  const excluded = PROXY_EXCLUSIONS[pathKey];
  if (excluded) return { text: excluded, key: proxyBlockedKeyFor(pathKey) };
  if (interactive) {
    return { text: GENERIC_PROXY_BLOCKED.interactive, key: 'commands.proxyBlocked.interactive' };
  }
  if (plane === 'config') {
    return { text: GENERIC_PROXY_BLOCKED.localConfig, key: 'commands.proxyBlocked.localConfig' };
  }
  if (plane === 'other') {
    return { text: GENERIC_PROXY_BLOCKED.localTooling, key: 'commands.proxyBlocked.localTooling' };
  }
  return undefined;
}

// ---------- Args ----------
