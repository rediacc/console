import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WK_PRODUCT_DOMAIN } from '../../../shared/src/config/well-known.generated.js';
import { mountOffline } from '../offline.js';
import { mountPicker } from '../picker.js';
import type { HttpGet } from '../servers.js';
import type { ShellState } from '../shell.js';
import { STRINGS } from '../strings.js';

/** The preset origins, composed as servers.ts composes them. */
const origin = (region: string): string => `https://${region}.${WK_PRODUCT_DOMAIN}`;
const EU = origin('eu');
const US = origin('us');
const ASIA = origin('asia');

const s = STRINGS.en!;

function fakeShell(state: ShellState) {
  return {
    state,
    getState: vi.fn(() => Promise.resolve(state)),
    saveList: vi.fn(({ json }: { json: string }) => {
      state.saved = json;
      return Promise.resolve();
    }),
    select: vi.fn(() => Promise.resolve()),
    openPicker: vi.fn(() => Promise.resolve()),
    retry: vi.fn(() => Promise.resolve()),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const okGet: HttpGet = () => Promise.resolve({ status: 200, data: { apiVersion: 1 } });

describe('server picker', () => {
  let root: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    root = document.getElementById('app')!;
  });

  it('shows the explanation, the cloud regions and the saved servers', async () => {
    const shell = fakeShell({
      selected: null,
      saved: JSON.stringify([{ origin: 'https://rediacc.example.com' }]),
    });
    await mountPicker(root, { shell, get: okGet, strings: s });
    expect(root.querySelector('[data-testid=explain]')?.textContent).toContain(
      'https://rediacc.example.com'
    );
    const origins = [...root.querySelectorAll<HTMLButtonElement>('button.server')].map(
      (b) => b.dataset.origin
    );
    expect(origins).toEqual([EU, US, ASIA, 'https://rediacc.example.com']);
  });

  it('probes a custom server, saves it and selects it', async () => {
    const shell = fakeShell({ selected: null, saved: null });
    const get = vi.fn(okGet);
    await mountPicker(root, { shell, get, strings: s });
    root.querySelector<HTMLInputElement>('#server-url')!.value = 'rediacc.example.com/whatever';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(get).toHaveBeenCalledWith(
      'https://rediacc.example.com/account/api/v1/.well-known/server-info'
    );
    expect(JSON.parse(shell.state.saved!)).toEqual([
      { origin: 'https://rediacc.example.com', label: 'rediacc.example.com', preset: false },
    ]);
    expect(shell.select).toHaveBeenCalledWith({ origin: 'https://rediacc.example.com' });
  });

  it('fills in the server of an app link and connects to it only when a person says so', async () => {
    const page = 'https://rediacc.example.com:8443/account/approve/r1';
    const shell = fakeShell({
      selected: null,
      saved: null,
      link: `rediacc://open?url=${encodeURIComponent(page)}`,
    });
    const get = vi.fn(okGet);
    await mountPicker(root, { shell, get, strings: s });
    await flush();
    expect(root.querySelector<HTMLInputElement>('#server-url')!.value).toBe(
      'https://rediacc.example.com:8443'
    );
    expect(get).not.toHaveBeenCalled();
    expect(shell.select).not.toHaveBeenCalled();
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(shell.select).toHaveBeenCalledWith({ origin: 'https://rediacc.example.com:8443' });
  });

  it('refuses an http address without probing it', async () => {
    const shell = fakeShell({ selected: null, saved: null });
    const get = vi.fn(okGet);
    await mountPicker(root, { shell, get, strings: s });
    root.querySelector<HTMLInputElement>('#server-url')!.value = 'http://rediacc.example.com';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(get).not.toHaveBeenCalled();
    expect(root.querySelector('[data-testid=status]')?.textContent).toBe(s.errInsecure);
    expect(shell.select).not.toHaveBeenCalled();
  });

  it('does not select a server that fails the probe', async () => {
    const shell = fakeShell({ selected: null, saved: null });
    await mountPicker(root, {
      shell,
      get: () => Promise.resolve({ status: 200, data: { apiVersion: 9 } }),
      strings: s,
    });
    root.querySelector<HTMLButtonElement>('button.server')!.click();
    await flush();
    expect(root.querySelector('[data-testid=status]')?.textContent).toBe(s.errApiVersion);
    expect(shell.select).not.toHaveBeenCalled();
  });

  it('removes a saved server', async () => {
    const shell = fakeShell({
      selected: null,
      saved: JSON.stringify([{ origin: 'https://rediacc.example.com' }]),
    });
    await mountPicker(root, { shell, get: okGet, strings: s });
    root.querySelector<HTMLButtonElement>('button.remove')!.click();
    expect(root.querySelectorAll('button.server')).toHaveLength(3);
    expect(JSON.parse(shell.state.saved!)).toEqual([]);
  });
});

describe('offline page', () => {
  it('offers retry and another server', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app')!;
    const shell = fakeShell({ selected: 'https://rediacc.example.com', saved: null });
    await mountOffline(root, { shell, strings: s });
    expect(root.textContent).toContain('https://rediacc.example.com');
    const [retry, change] = [...root.querySelectorAll('button')];
    retry!.click();
    change!.click();
    expect(shell.retry).toHaveBeenCalled();
    expect(shell.openPicker).toHaveBeenCalled();
  });
});
