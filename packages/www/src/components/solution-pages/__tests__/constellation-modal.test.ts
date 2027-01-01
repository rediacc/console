import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { autoplays, type PlayableVideo, playWithSound } from '../../live/modal-video';
import {
  type ClickLike,
  createConstellationModal,
  firstView,
  isPlainPrimaryClick,
  type ModalEnv,
  type ModalHandle,
  type ModalTarget,
} from '../constellation-modal';

const target = (slug: string, has: { video?: boolean; chat?: boolean } = {}): ModalTarget => ({
  slug,
  label: slug.toUpperCase(),
  href: `/en/solutions/${slug}`,
  category: 'Backups',
  blurb: `${slug} in one line.`,
  video: has.video ?? true,
  chat: has.chat ?? true,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A fake page: records what the controller does to it, with a history stack whose Back pops through onPop. */
function fakePage({ fail = false } = {}) {
  const log: string[] = [];
  const state = { loads: 0, depth: 0, shown: [] as string[] };
  const handle: ModalHandle = {
    show: (t, view) => {
      state.shown.push(`${t.slug}:${view}`);
      log.push(`show ${t.slug} ${view}`);
    },
    hide: () => log.push('hide'),
  };
  let onPop = () => undefined as void;
  const env: ModalEnv = {
    load: () => {
      state.loads++;
      log.push('load');
      return fail ? Promise.reject(new Error('offline')) : Promise.resolve(handle);
    },
    pushHistory: () => {
      state.depth++;
      log.push('push');
    },
    // The browser's popstate comes after the Back, like the real one.
    backHistory: () => {
      state.depth--;
      log.push('back');
      queueMicrotask(() => onPop());
    },
    focusNode: (slug) => log.push(`focus ${slug}`),
    navigate: (href) => log.push(`navigate ${href}`),
  };
  const modal = createConstellationModal(env);
  onPop = () => modal.onPop();
  return { modal, log, state };
}

const click = (over: Partial<ClickLike> = {}): ClickLike => ({
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  ...over,
});

describe('isPlainPrimaryClick', () => {
  it('takes only a plain primary click; the link keeps every other', () => {
    expect(isPlainPrimaryClick(click())).toBe(true);
    expect(isPlainPrimaryClick(click({ button: 1 }))).toBe(false);
    expect(isPlainPrimaryClick(click({ metaKey: true }))).toBe(false);
    expect(isPlainPrimaryClick(click({ ctrlKey: true }))).toBe(false);
    expect(isPlainPrimaryClick(click({ shiftKey: true }))).toBe(false);
    expect(isPlainPrimaryClick(click({ altKey: true }))).toBe(false);
    expect(isPlainPrimaryClick(click({ defaultPrevented: true }))).toBe(false);
  });
});

describe('firstView: video first, else the app, else a plain link', () => {
  it('opens on the video when the solution has one, with or without a chat', () => {
    expect(firstView({ video: true, chat: true })).toBe('video');
    expect(firstView({ video: true, chat: false })).toBe('video');
  });
  it('opens on the app when the solution has no published video', () => {
    expect(firstView({ video: false, chat: true })).toBe('app');
  });
  it('has no modal for a solution with neither: the link navigates', () => {
    expect(firstView({ video: false, chat: false })).toBeNull();
  });
});

describe('createConstellationModal', () => {
  it('opens on the video, then pushes one history entry', async () => {
    const { modal, log, state } = fakePage();
    expect(modal.click(target('failover-testing'))).toBe(true);
    await flush();
    expect(state.shown).toEqual(['failover-testing:video']);
    expect(log).toEqual(['load', 'show failover-testing video', 'push']);
    expect(state.depth).toBe(1);
    expect(modal.openSlug()).toBe('failover-testing');
  });

  it('opens on the app for a solution without a video', async () => {
    const { modal, state } = fakePage();
    modal.click(target('encryption', { video: false }));
    await flush();
    expect(state.shown).toEqual(['encryption:app']);
  });

  it('leaves a node with neither video nor chat to the link (no load, no history)', async () => {
    const { modal, log } = fakePage();
    expect(modal.click(target('integrations', { video: false, chat: false }))).toBe(false);
    await flush();
    expect(log).toEqual([]);
    expect(modal.openSlug()).toBeNull();
  });

  it('loads the modal once, on the first click only', async () => {
    const { modal, state } = fakePage();
    expect(state.loads).toBe(0);
    modal.click(target('a'));
    await flush();
    modal.close();
    await flush();
    modal.click(target('b'));
    await flush();
    expect(state.loads).toBe(1);
  });

  it('close (Esc, the close button, the backdrop) steps back in history; the pop hides it and focuses the node', async () => {
    const { modal, log, state } = fakePage();
    modal.click(target('a'));
    await flush();
    modal.close();
    await flush();
    expect(state.depth).toBe(0);
    expect(log.slice(-3)).toEqual(['back', 'hide', 'focus a']);
    expect(modal.openSlug()).toBeNull();
    // A second close with nothing open does nothing.
    const before = log.length;
    modal.close();
    await flush();
    expect(log.length).toBe(before);
  });

  it("the browser's Back closes it: the pop alone hides it and returns focus", async () => {
    const { modal, log } = fakePage();
    modal.click(target('b'));
    await flush();
    modal.onPop();
    await flush();
    expect(log.slice(-2)).toEqual(['hide', 'focus b']);
    expect(log).not.toContain('back');
    expect(modal.openSlug()).toBeNull();
  });

  it('ignores a pop while closed (another history entry of the page)', () => {
    const { modal, log } = fakePage();
    modal.onPop();
    expect(log).toEqual([]);
  });

  it('a close while the modal still loads cancels it without touching history', async () => {
    const { modal, log, state } = fakePage();
    modal.click(target('a'));
    modal.close();
    await flush();
    expect(state.shown).toEqual([]);
    expect(state.depth).toBe(0);
    expect(log).toContain('focus a');
    expect(log).not.toContain('back');
  });

  it('a newer click wins over a load still in flight, and pushes one entry', async () => {
    const { modal, state } = fakePage();
    modal.click(target('a'));
    modal.click(target('b'));
    await flush();
    expect(state.shown).toEqual(['b:video']);
    expect(state.depth).toBe(1);
  });

  it('navigates to the page when the modal cannot load, and tries again on the next click', async () => {
    const { modal, log, state } = fakePage({ fail: true });
    modal.click(target('a'));
    await flush();
    expect(log).toContain('navigate /en/solutions/a');
    expect(log).not.toContain('push');
    expect(modal.openSlug()).toBeNull();
    modal.click(target('b'));
    await flush();
    expect(state.loads).toBe(2);
  });
});

describe('the intro video start', () => {
  const fakeVideo = (allow: 'sound' | 'muted' | 'none'): PlayableVideo & { tries: boolean[] } => {
    const v = {
      muted: false,
      tries: [] as boolean[],
      play() {
        v.tries.push(v.muted);
        const ok = allow === 'sound' || (allow === 'muted' && v.muted);
        return ok ? Promise.resolve() : Promise.reject(new Error('NotAllowedError'));
      },
    };
    return v;
  };

  it('plays with sound when the browser allows it', async () => {
    const v = fakeVideo('sound');
    expect(await playWithSound(v)).toBe('sound');
    expect(v.muted).toBe(false);
  });

  it('falls back to muted (the modal then offers to unmute)', async () => {
    const v = fakeVideo('muted');
    expect(await playWithSound(v)).toBe('muted');
    expect(v.tries).toEqual([false, true]);
    expect(v.muted).toBe(true);
  });

  it('leaves the paused player when even a muted start is refused', async () => {
    expect(await playWithSound(fakeVideo('none'))).toBe('blocked');
  });

  it("does not autoplay under reduced motion (the poster and the player's play control)", () => {
    expect(autoplays(false)).toBe(true);
    expect(autoplays(true)).toBe(false);
  });
});

describe('SolutionConstellation.astro', () => {
  const source = readFileSync(
    fileURLToPath(new URL('../SolutionConstellation.astro', import.meta.url)),
    'utf8'
  );
  const script = source.slice(source.lastIndexOf('<script>'));

  it('imports the modal island only with a dynamic import, so the first JS does not carry it', () => {
    expect(script).toContain("import('../live/constellation-modal-mount')");
    const staticImports = [...script.matchAll(/^\s*import\s[^;]*?from\s+'([^']+)'/gm)].map(
      (m) => m[1]
    );
    expect(staticImports).toEqual(['./constellation-modal']);
  });

  it('keeps every node a real link', () => {
    expect(source).toMatch(/<a\s+class="cx-n"\s+href=\{n\.href\}/);
  });

  it('has retired the popover and the docked player', () => {
    expect(source).not.toMatch(/cx-pop|cx-player|cx--playing|popover=/);
  });
});

describe('ConstellationModal.tsx', () => {
  const source = readFileSync(
    fileURLToPath(new URL('../../live/ConstellationModal.tsx', import.meta.url)),
    'utf8'
  );

  it("is the site's Overlay (role=dialog, aria-modal, labelled, focus trap, Esc), labelled by the solution", () => {
    expect(source).toContain("import Overlay from '../Overlay'");
    expect(source).toMatch(/<Overlay[\s\S]*?label=\{target\.label\}/);
    const overlay = readFileSync(
      fileURLToPath(new URL('../../Overlay.tsx', import.meta.url)),
      'utf8'
    );
    expect(overlay).toMatch(/role="dialog"\s+aria-modal="true"\s+aria-label=\{label\}/);
  });

  it("plays the site's video player, built by the site's own mount on demand", () => {
    expect(source).toContain("from '../../scripts/tutorial-video-mount'");
    expect(source).toContain('mountPlayers([stage])');
  });
});
