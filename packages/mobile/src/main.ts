/** Entry of the bundled pages: index.html mounts the picker, offline.html the offline page. */

import { mountOffline } from './offline.js';
import { mountPicker } from './picker.js';
import { nativeGet, ServerShell } from './shell.js';
import { pickLocale, stringsFor } from './strings.js';

const root = document.getElementById('app');
if (root) {
  const strings = stringsFor(navigator.languages);
  document.documentElement.lang = pickLocale(navigator.languages);
  document.documentElement.dir = document.documentElement.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = strings.title;
  if (document.body.dataset.page === 'offline') {
    void mountOffline(root, { shell: ServerShell, strings });
  } else {
    void mountPicker(root, { shell: ServerShell, get: nativeGet, strings });
  }
}
