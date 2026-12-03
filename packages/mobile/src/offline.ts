/** The offline page the shell shows when the selected server fails to load (Capacitor `server.errorPath`). */

import type { ServerShellPlugin } from './shell.js';
import type { Strings } from './strings.js';

export async function mountOffline(
  root: HTMLElement,
  deps: { shell: Pick<ServerShellPlugin, 'getState' | 'retry' | 'openPicker'>; strings: Strings }
): Promise<void> {
  const { shell, strings: s } = deps;
  const doc = root.ownerDocument;
  const state = await shell.getState();
  const main = doc.createElement('main');
  main.className = 'offline';
  const h1 = doc.createElement('h1');
  h1.textContent = s.offlineTitle;
  const p = doc.createElement('p');
  p.textContent = s.offlineBody;
  main.append(h1, p);
  if (state.selected) {
    const where = doc.createElement('p');
    where.className = 'origin';
    where.textContent = state.selected;
    main.append(where);
  }
  const retry = doc.createElement('button');
  retry.type = 'button';
  retry.textContent = s.retry;
  retry.addEventListener('click', () => void shell.retry());
  const change = doc.createElement('button');
  change.type = 'button';
  change.className = 'secondary';
  change.textContent = s.changeServer;
  change.addEventListener('click', () => void shell.openPicker());
  main.append(retry, change);
  root.replaceChildren(main);
}
