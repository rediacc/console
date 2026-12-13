import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  type ClickLike,
  createConstellationPlayer,
  isPlainPrimaryClick,
  type PlayerEnv,
  type PlayerHandle,
  type PlayerTarget,
} from '../constellation-player';

const target = (slug: string): PlayerTarget => ({
  slug,
  label: slug.toUpperCase(),
  href: `/en/solutions/${slug}`,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A fake page: records what the controller does to it. */
function fakeEnv({ wide = true, fail = false } = {}) {
  const log: string[] = [];
  const state = {
    wide,
    loads: 0,
    shown: [] as string[],
    active: null as string | null,
    placed: null as { slug: string | null; wide: boolean } | null,
  };
  const handle: PlayerHandle = {
    show: (t) => {
      state.shown.push(t.slug);
      log.push(`show ${t.slug}`);
    },
    hide: () => log.push('hide'),
  };
  const env: PlayerEnv = {
    wide: () => state.wide,
    load: () => {
      state.loads++;
      log.push('load');
      return fail ? Promise.reject(new Error('offline')) : Promise.resolve(handle);
    },
    place: (slug, w) => {
      state.placed = { slug, wide: w };
      log.push(`place ${slug ?? 'none'} ${w ? 'wide' : 'list'}`);
    },
    markActive: (slug) => {
      state.active = slug;
    },
    focusPlayer: () => log.push('focus player'),
    focusNode: (slug) => log.push(`focus ${slug}`),
    navigate: (href) => log.push(`navigate ${href}`),
  };
  return { env, log, state };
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

describe('createConstellationPlayer', () => {
  it('opens a chat beside the stage, marks the node and moves focus into the player', async () => {
    const { env, log, state } = fakeEnv();
    const player = createConstellationPlayer(env);
    expect(player.click(target('failover-testing'))).toBe(true);
    expect(state.active).toBe('failover-testing');
    expect(state.placed).toEqual({ slug: 'failover-testing', wide: true });
    await flush();
    expect(state.shown).toEqual(['failover-testing']);
    expect(log.at(-1)).toBe('focus player');
    expect(player.openSlug()).toBe('failover-testing');
  });

  it('loads the player once, on the first play only', async () => {
    const { env, state } = fakeEnv();
    const player = createConstellationPlayer(env);
    expect(state.loads).toBe(0);
    player.click(target('a'));
    player.click(target('b'));
    await flush();
    player.click(target('c'));
    await flush();
    expect(state.loads).toBe(1);
  });

  it('switches the chat when another node is clicked', async () => {
    const { env, state } = fakeEnv();
    const player = createConstellationPlayer(env);
    player.click(target('a'));
    await flush();
    player.click(target('b'));
    await flush();
    expect(state.active).toBe('b');
    expect(state.shown).toEqual(['a', 'b']);
    expect(player.openSlug()).toBe('b');
  });

  it('a newer click wins over a load still in flight', async () => {
    const { env, state } = fakeEnv();
    const player = createConstellationPlayer(env);
    player.click(target('a'));
    player.click(target('b'));
    await flush();
    expect(state.shown).toEqual(['b']);
  });

  it('closes on the open node again, hides the player and returns focus to the node', async () => {
    const { env, log, state } = fakeEnv();
    const player = createConstellationPlayer(env);
    player.click(target('a'));
    await flush();
    player.click(target('a'));
    await flush();
    expect(player.openSlug()).toBeNull();
    expect(state.active).toBeNull();
    expect(state.placed).toEqual({ slug: null, wide: true });
    expect(log).toContain('hide');
    expect(log).toContain('focus a');
  });

  it('closes on Escape or the close button (close) and returns focus to the node', async () => {
    const { env, log } = fakeEnv();
    const player = createConstellationPlayer(env);
    player.click(target('b'));
    await flush();
    player.close();
    expect(log.at(-1)).toBe('focus b');
    // A second close with nothing open does nothing.
    const before = log.length;
    player.close();
    expect(log.length).toBe(before);
  });

  it('opens inline under the node below 1200px and moves with a resize across it', () => {
    const { env, state } = fakeEnv({ wide: false });
    const player = createConstellationPlayer(env);
    player.click(target('a'));
    expect(state.placed).toEqual({ slug: 'a', wide: false });
    state.wide = true;
    player.relayout();
    expect(state.placed).toEqual({ slug: 'a', wide: true });
  });

  it('a closed player ignores a resize', () => {
    const { env, state } = fakeEnv();
    const player = createConstellationPlayer(env);
    player.relayout();
    expect(state.placed).toBeNull();
  });

  it('navigates to the page when the player cannot load, and tries again on the next click', async () => {
    const { env, log, state } = fakeEnv({ fail: true });
    const player = createConstellationPlayer(env);
    player.click(target('a'));
    await flush();
    expect(log).toContain('navigate /en/solutions/a');
    expect(player.openSlug()).toBeNull();
    expect(state.active).toBeNull();
    player.click(target('b'));
    await flush();
    expect(state.loads).toBe(2);
  });
});

describe('SolutionConstellation.astro', () => {
  const source = readFileSync(
    fileURLToPath(new URL('../SolutionConstellation.astro', import.meta.url)),
    'utf8'
  );
  const script = source.slice(source.lastIndexOf('<script>'));

  it('imports the player island only with a dynamic import, so the first JS does not carry it', () => {
    expect(script).toContain("import('../live/constellation-player-mount')");
    const staticImports = [...script.matchAll(/^\s*import\s[^;]*?from\s+'([^']+)'/gm)].map(
      (m) => m[1]
    );
    expect(staticImports).toEqual(['./constellation-player']);
  });

  it('keeps every node a real link', () => {
    expect(source).toMatch(/<a\s+class="cx-n"\s+href=\{n\.href\}/);
  });
});
