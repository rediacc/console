/**
 * The public host of a pull-request preview Worker (PLAN-openbao-migration OB8).
 *
 * Previews run in their own Cloudflare account, so their workers.dev host differs from the one of
 * every other Worker. `.ci/config/preview-account.json` holds the same subdomain for the CI steps,
 * and `.ci/rediacc_ci/tests/test_preview_account_isolation.py` keeps the two equal.
 */

export const PREVIEW_WORKERS_SUBDOMAIN = 'rediacc-pr-preview';

/** `<subdomain>.workers.dev`, the part after a preview Worker's name. */
export const PREVIEW_WORKERS_HOST = `${PREVIEW_WORKERS_SUBDOMAIN}.workers.dev`;

/** A preview host's first label, which is also its release channel; null for any other host. */
export function previewWorkerLabel(hostname: string): string | null {
  if (!hostname.endsWith(`.${PREVIEW_WORKERS_HOST}`)) return null;
  return hostname.slice(0, hostname.indexOf('.')) || null;
}
