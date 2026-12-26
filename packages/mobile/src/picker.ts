/**
 * The server picker page (Design J4): presets, saved servers, a custom URL validated through server-info, and the
 * plain explanation of what the choice means. DOM only through the `root` it is given, so tests drive it in jsdom.
 */

import {
  forgetServer,
  type HttpGet,
  normalizeServerUrl,
  type ProbeResult,
  parseSaved,
  pickerEntries,
  probeServer,
  rememberServer,
  type ServerEntry,
} from './servers.js';
import { linkedPage, type ServerShellPlugin } from './shell.js';
import type { Strings } from './strings.js';

export interface PickerDeps {
  shell: Pick<ServerShellPlugin, 'getState' | 'saveList' | 'select'>;
  get: HttpGet;
  strings: Strings;
}

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string> = {},
  text?: string
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

function probeMessage(result: Exclude<ProbeResult, { ok: true }>, s: Strings): string {
  switch (result.reason) {
    case 'unreachable':
      return s.errUnreachable;
    case 'not-rediacc':
      return s.errNotRediacc;
    case 'api-version':
      return s.errApiVersion;
  }
}

export async function mountPicker(root: HTMLElement, deps: PickerDeps): Promise<void> {
  const { shell, get, strings: s } = deps;
  const doc = root.ownerDocument;
  const state = await shell.getState();
  let saved: ServerEntry[] = parseSaved(state.saved);

  root.replaceChildren();
  const main = el(doc, 'main', { class: 'picker' });
  main.append(
    el(doc, 'h1', {}, s.title),
    el(doc, 'p', { class: 'explain', 'data-testid': 'explain' }, s.explain)
  );

  const status = el(doc, 'p', {
    class: 'status',
    role: 'status',
    'aria-live': 'polite',
    'data-testid': 'status',
  });
  const lists = el(doc, 'div');

  const connect = async (origin: string): Promise<void> => {
    status.textContent = s.checking;
    status.className = 'status';
    main.setAttribute('aria-busy', 'true');
    const result = await probeServer(origin, get);
    main.removeAttribute('aria-busy');
    if (!result.ok) {
      status.textContent = probeMessage(result, s);
      status.className = 'status error';
      return;
    }
    saved = rememberServer(saved, origin);
    await shell.saveList({ json: JSON.stringify(saved) });
    status.textContent = '';
    await shell.select({ origin });
  };

  const renderEntry = (entry: ServerEntry): HTMLLIElement => {
    const li = el(doc, 'li');
    const btn = el(doc, 'button', { type: 'button', class: 'server', 'data-origin': entry.origin });
    btn.append(
      el(doc, 'span', { class: 'label' }, entry.label),
      el(doc, 'span', { class: 'origin' }, entry.origin)
    );
    btn.addEventListener('click', () => void connect(entry.origin));
    li.append(btn);
    if (!entry.preset) {
      const rm = el(
        doc,
        'button',
        { type: 'button', class: 'remove', 'aria-label': `${s.remove} ${entry.label}` },
        s.remove
      );
      rm.addEventListener('click', () => {
        saved = forgetServer(saved, entry.origin);
        void shell.saveList({ json: JSON.stringify(saved) });
        renderLists();
      });
      li.append(rm);
    }
    return li;
  };

  const renderLists = (): void => {
    lists.replaceChildren();
    const entries = pickerEntries(saved);
    const sections: [string, ServerEntry[]][] = [
      [s.cloudHeading, entries.filter((e) => e.preset)],
      [s.savedHeading, entries.filter((e) => !e.preset)],
    ];
    for (const [heading, group] of sections) {
      if (group.length === 0) continue;
      const section = el(doc, 'section');
      const ul = el(doc, 'ul', { class: 'servers' });
      ul.append(...group.map(renderEntry));
      section.append(el(doc, 'h2', {}, heading), ul);
      lists.append(section);
    }
  };

  const form = el(doc, 'form', { class: 'custom', novalidate: '' });
  const label = el(doc, 'label', { for: 'server-url' }, s.customLabel);
  const input = el(doc, 'input', {
    id: 'server-url',
    name: 'server-url',
    type: 'url',
    inputmode: 'url',
    autocomplete: 'url',
    autocapitalize: 'off',
    spellcheck: 'false',
    placeholder: 'https://rediacc.example.com',
  });
  const submit = el(doc, 'button', { type: 'submit' }, s.connect);
  // A link to a page on another server fills in its address; connecting to it stays a person's choice.
  input.value = linkedPage(state.link)?.origin ?? '';
  form.append(el(doc, 'h2', {}, s.customHeading), label, input, submit);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const norm = normalizeServerUrl(input.value);
    if (!norm.ok) {
      status.textContent = { empty: s.errEmpty, insecure: s.errInsecure, invalid: s.errInvalid }[
        norm.reason
      ];
      status.className = 'status error';
      return;
    }
    void connect(norm.origin);
  });

  renderLists();
  main.append(lists, form, status);
  root.append(main);
}
