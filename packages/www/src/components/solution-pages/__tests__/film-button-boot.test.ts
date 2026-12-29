import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootScript } from '../../pricing/size-it-boot';
import { type FilmButton, filmButtonBoot } from '../film-button-boot';

const FILM = 'https://media.example/film.mp4';
const page = { href: '' };

/** The button and what is around it, as the script finds them: it reads no other part of the page. */
function button() {
  const attributes = new Map<string, string>();
  const link = Object.assign(new EventTarget(), {
    href: FILM,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
    click: () => void press('click'),
  }) as unknown as FilmButton;
  const onError: { run: (event: object) => void; capture: boolean }[] = [];
  const parent = {
    querySelector: () => link,
    addEventListener: (_type: string, run: (event: object) => void, capture = false) =>
      void onError.push({ run, capture }),
  };
  /** A load error of something inside the parent: it does not bubble, so the parent hears it while capturing only. */
  const fail = (child: object = { tagName: 'SCRIPT', type: 'module' }) => {
    for (const { run, capture } of onError) if (capture) run({ target: child });
  };
  /** True when the browser would follow the link. */
  const press = (type: string, init: object = {}) =>
    link.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), init));
  // Run as the page runs it: from its own source.
  vi.stubGlobal('document', { currentScript: { parentElement: parent } });
  new Function(bootScript(filmButtonBoot))();
  return { link, press, attributes, fail };
}

describe('filmButtonBoot: a press before the module of the theater has run', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    page.href = '';
    vi.stubGlobal('location', page);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits, and opens the film once when the module is ready', () => {
    const { link, press, attributes } = button();
    expect(press('click')).toBe(false);
    expect(press('click')).toBe(false);
    expect(attributes.get('aria-busy')).toBe('true');
    vi.advanceTimersByTime(2000);
    const open = vi.fn();
    link.filmReady?.(open);
    expect(open).toHaveBeenCalledTimes(1);
    expect(attributes.has('aria-busy')).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(page.href).toBe('');
  });

  it('opens nothing by itself when nobody pressed, and at once on a press after that', () => {
    const { link, press } = button();
    const open = vi.fn();
    link.filmReady?.(open);
    expect(open).not.toHaveBeenCalled();
    expect(press('click')).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('follows the link after 4 seconds without the module, which then opens nothing any more', () => {
    const { link, press } = button();
    press('click');
    vi.advanceTimersByTime(3999);
    expect(page.href).toBe('');
    vi.advanceTimersByTime(1);
    expect(page.href).toBe(FILM);
    const open = vi.fn();
    link.filmReady?.(open);
    expect(open).not.toHaveBeenCalled();
  });

  it('follows the link at once when the module cannot be loaded, pressed before or after that', () => {
    const before = button();
    before.press('click');
    before.fail();
    expect(page.href).toBe(FILM);

    page.href = '';
    const after = button();
    after.fail();
    expect(page.href).toBe('');
    expect(after.press('click')).toBe(true);
  });

  it('takes no notice of anything else that fails to load beside the button', () => {
    const { link, press, fail } = button();
    press('click');
    fail({ tagName: 'IMG' });
    fail({ tagName: 'SCRIPT', type: '' });
    expect(page.href).toBe('');
    const open = vi.fn();
    link.filmReady?.(open);
    expect(open).toHaveBeenCalledTimes(1);
    expect(press('click')).toBe(false);
  });

  it('leaves a press with a modifier key to the browser', () => {
    const { press } = button();
    for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey'])
      expect(press('click', { [key]: true }), key).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(page.href).toBe('');
  });

  it('takes Space as a press, and no other key', () => {
    const { link, press } = button();
    const open = vi.fn();
    link.filmReady?.(open);
    expect(press('keydown', { key: 'a' })).toBe(true);
    expect(open).not.toHaveBeenCalled();
    expect(press('keydown', { key: ' ' })).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('stands right after the link and before the module, which only says that it is ready', () => {
    const source = readFileSync(new URL('../SPFilmButton.astro', import.meta.url), 'utf8');
    const boot = source.indexOf('set:html={bootScript(filmButtonBoot)}');
    expect(boot).toBeGreaterThan(source.indexOf('</a>'));
    expect(source.indexOf('filmReady')).toBeGreaterThan(boot);
    expect(source).not.toContain('addEventListener');
  });
});
