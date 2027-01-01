import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Overlay, { engageOverlay } from '../Overlay';

/** A focusable stand-in that records focus on the fake document. */
function focusable(doc: FakeDocument, name: string) {
  const el = {
    name,
    focus: () => {
      doc.activeElement = el;
    },
  };
  return el;
}

interface FakeDocument extends EventTarget {
  body: { style: { overflow: string } };
  activeElement: unknown;
}

let doc: FakeDocument;

beforeEach(() => {
  doc = Object.assign(new EventTarget(), {
    body: { style: { overflow: '' } },
    activeElement: null,
  });
  vi.stubGlobal('document', doc);
  // Run the focus move at once.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const opener = focusable(doc, 'opener');
  const first = focusable(doc, 'first');
  const last = focusable(doc, 'last');
  const panel = { querySelectorAll: () => [first, last], querySelector: () => first };
  const dismiss = vi.fn();
  opener.focus();
  const release = engageOverlay({
    panel: () => panel as unknown as HTMLElement,
    dismiss,
    restoreFocus: () => opener as unknown as HTMLElement,
  });
  const key = (k: string, shiftKey = false) => {
    const ev = Object.assign(new Event('keydown', { cancelable: true }), { key: k, shiftKey });
    doc.dispatchEvent(ev);
    return ev;
  };
  return { opener, first, last, dismiss, release, key };
}

describe('engageOverlay (open and unsuspended)', () => {
  it('locks the scroll, moves focus in, traps Tab and closes on Escape', () => {
    const { first, last, dismiss, key, release } = setup();
    expect(doc.body.style.overflow).toBe('hidden');
    expect(doc.activeElement).toBe(first);
    last.focus();
    expect(key('Tab').defaultPrevented).toBe(true);
    expect(doc.activeElement).toBe(first);
    key('Escape');
    expect(dismiss).toHaveBeenCalledOnce();
    release();
  });

  it('released (a suspension or a close): scroll unlocked, trap and Escape off, focus back on the opener', () => {
    const { opener, last, dismiss, release, key } = setup();
    release();
    expect(doc.body.style.overflow).toBe('');
    expect(doc.activeElement).toBe(opener);
    last.focus();
    expect(key('Tab').defaultPrevented).toBe(false);
    key('Escape');
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('engaging again (leaving a suspension) locks and moves focus into the panel again', () => {
    const { first, release, opener } = setup();
    release();
    expect(doc.activeElement).toBe(opener);
    const again = engageOverlay({
      panel: () => ({ querySelector: () => first }) as unknown as HTMLElement,
      dismiss: () => undefined,
      restoreFocus: () => opener as unknown as HTMLElement,
    });
    expect(doc.body.style.overflow).toBe('hidden');
    expect(doc.activeElement).toBe(first);
    again();
    expect(doc.body.style.overflow).toBe('');
  });
});

describe('Overlay markup', () => {
  const render = (suspended?: boolean) =>
    renderToStaticMarkup(
      <Overlay
        open
        onClose={() => undefined}
        label="Intro"
        closeLabel="Close"
        suspended={suspended}
      >
        <video />
      </Overlay>
    );

  it('suspended: hidden and aria-hidden, content still rendered', () => {
    const html = render(true);
    expect(html).toMatch(/<div class="overlay-backdrop"[^>]* hidden=""/);
    expect(html).toMatch(/<div class="overlay-backdrop"[^>]* aria-hidden="true"/);
    expect(html).toContain('<video>');
    expect(html).toContain('role="dialog"');
  });

  it('not suspended: neither attribute', () => {
    const html = render(false);
    expect(html).not.toContain('hidden=""');
    expect(html).not.toContain('aria-hidden="true" ');
    expect(html).toMatch(/<div class="overlay-backdrop"><div/);
  });
});
