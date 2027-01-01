/**
 * Loads the script of Cloudflare Turnstile for every page that shows the check. The React widget can load it too, but it
 * tells nobody when a browser blocks the script, and it leaves the dead tag in the page, so no later try loads anything.
 */
const SOURCE = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
/** A script that says nothing for so long counts as blocked. */
const PATIENCE_MS = 15_000;

/**
 * Calls `failed` when the script cannot load; the next call then tries again. `ready` is for a page that draws the widget
 * itself: the React widget sees the running script on its own.
 */
export function loadRobotCheck(failed: () => void, ready: () => void = () => {}): () => void {
  if ('turnstile' in window) {
    ready();
    return () => undefined;
  }
  let script = document.querySelector<HTMLScriptElement>(`script[src^="${SOURCE}"]`);
  if (!script) {
    const added = document.createElement('script');
    added.src = `${SOURCE}?render=explicit`;
    added.async = true;
    const timer = setTimeout(() => added.dispatchEvent(new Event('error')), PATIENCE_MS);
    added.addEventListener('load', () => clearTimeout(timer));
    added.addEventListener('error', () => {
      clearTimeout(timer);
      added.remove();
    });
    document.head.append(added);
    script = added;
  }
  const tag = script;
  tag.addEventListener('load', ready);
  tag.addEventListener('error', failed);
  return () => {
    tag.removeEventListener('load', ready);
    tag.removeEventListener('error', failed);
  };
}
