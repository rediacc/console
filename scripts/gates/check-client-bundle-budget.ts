#!/usr/bin/env tsx
/**
 * How much JavaScript the homepage (and, since 2026-12-13, a solution page) makes a visitor download and parse.
 *
 * THE NUMBER TODAY: 576,294 decoded bytes, 1.15x the budget. Wave 1's locale chunking
 * brought this down from 7,043,755 B, so the header's old "red by a factor of fourteen"
 * is long spent -- but the figure was ALSO wrong in the other direction for as long as
 * this gate has been green. See below.
 *
 * IT WAS UNDER-REPORTING BY 124,673 B, and that is why this comment is rewritten rather
 * than retouched. `importSpecifiers` required whitespace after `import`, which minified
 * side-effect imports do not have, so the walk stopped at a 129-byte facade chunk and
 * never saw the 122,110 B `TutorialVideoPlayer` (plyr) that every homepage visitor in
 * every locale downloads. The gate passed at 451,621 B over a page shipping 576,294 B.
 * Fixed 2026-09-03; see agent/plans/PLAN-www-bundle-determinism.md for the full arithmetic,
 * including how it reconciles to the byte with CI run 33708505104.
 *
 * THE BUDGET IS 500,000 B AND IT IS DELIBERATELY SET WHERE THE FIX LANDS, not where the
 * site is. A budget set just above today's figure would be a gate that ratifies the
 * defect, which is exactly what raising it now would do.
 *
 * IT WALKS THE IMPORT GRAPH, WHICH IS THE ONLY WAY THE FIGURE IS TRUE. The homepage's own
 * HTML references six small scripts totalling about 41 kB and not one byte of React. The
 * 6.7 MB arrives transitively: an `<astro-island component-url="/assets/Navigation.*.js">`
 * imports a chunk, which imports the React chunk. Summing the `<script src>` tags would
 * report 41 kB and pass a 500 kB budget while the page shipped seven megabytes -- a green
 * gate over the exact defect it was written for.
 *
 * EVERY LOCALE IS BUDGETED, not just English. The locale set comes from `@rediacc/locales`,
 * and a page missing for a declared locale is a hard error rather than a locale that
 * quietly scores zero.
 *
 * NOT ONLY THE HOMEPAGE SINCE 2026-12-13. `/<locale>/solutions/environment-cloning` is
 * budgeted beside each homepage under the SAME two ceilings, because solution pages are
 * getting live React islands (the portal's chat bar and run animations from
 * `@rediacc/account-ui`), and a gate that reads only homepages would leave that weight
 * unmeasured. `/<locale>/pricing` is budgeted too, under its own lower ceiling that also counts
 * inline scripts (`PRICING_CEILING`). See `budgetedPages`; the page list is one function so the selftest walks the
 * list main walks.
 *
 * Usage:
 *   tsx scripts/gates/check-client-bundle-budget.ts [--dist <dir>] [--budget <bytes>] [--selftest]
 *
 * ---- gate ----
 * kind: shared-step
 * step: SEO
 * needs: node
 * lane: quality-www-build
 * slow: true
 * ---- end gate ----
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { SITE_LOCALES } from '@rediacc/locales';
import { controlRecorder, controlsPass } from '../lib/controls.js';
import { printTruncated } from '../lib/findings-report.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_DIST = 'packages/www/dist';

/**
 * The scorecard target for this program: homepage decoded JavaScript under 500,000 B.
 * Wave 1 (locale chunking) is what brings the figure under it.
 */
const DEFAULT_BUDGET = 500_000;

/**
 * THE DEFERRED CEILING, and why a second number rather than one bigger budget.
 *
 * Measured on the 2026-09-03 build: eager 454,184 B / 29 files, deferred 122,110 B / 1
 * (`TutorialVideoPlayer`, i.e. plyr). That deferred figure then went UNMEASURED: the bundler
 * began emitting dynamic imports with BACKTICKS (import(`./X.<hash>.js`)), which the
 * quote-only matcher below did not read, so every build reported "deferred 0 B" against this
 * ceiling until 2026-10-08. See `importSpecifiers`. Folding the deferred chunk into one 600 kB budget
 * would hide it; dropping it from the report entirely would let it grow without limit
 * behind an `import()`. So it is measured, named, and held to its own line.
 *
 * This split is only honest because the deferral is REAL. Until 2026-09-03 the hydrator
 * mounted on DOMContentLoaded, so every homepage visitor fetched the player whether or
 * not they watched anything -- calling that "deferred" would have been a fudge, and the
 * plan that proposed this split (agent/plans/PLAN-www-bundle-determinism.md section 3a) said
 * so in those words. What earns it: SPSolutionVideo.astro now server-renders a poster
 * and tutorial-video-hydrate.ts builds the player on first CLICK. A visitor who never
 * presses play never pays these bytes.
 *
 * 300,000 B SINCE 2026-10-08, by operator ruling ("Raise ceiling to 300 KB"), when the player
 * moved from Plyr to Video.js 10 (agent/plans/PLAN-plyr-to-videojs.md). Measured on that
 * build: the `TutorialVideoPlayer` chunk is 272,097 B (75,501 B at gzip -9) against plyr's
 * 120,598 B, and the floor is the packaged skin itself -- `VideoSkin` alone bundles to
 * 260,864 B with React external, 272,185 B with its `I18nProvider`; the Neutral and Compat
 * skins land within 1,100 B of it. The provider also brings 53 lazily imported Video.js
 * locale packs (153,471 B in the graph), of which a visitor fetches the ONE for the page's
 * locale: those are charged as their largest member (`te`, 5,193 B, on that build), see
 * `localeAlternatives`. Deferred total as this gate reports it: 277,290 B. Ejecting the skin to shed weight was measured at 2,786 lines plus a
 * Tailwind 4.3 toolchain this site does not have.
 *
 * VIDEO.JS 10.4.0, 2026-11-15: the player chunk grew 278,082 -> 291,366 B plus two new lazy sub-chunks (`text-cues`, `parse-vtt`, 3,802 B), and the gate read 316,291 B (the two figures sum to 295,168 B; the other 5,237 B of the 300,405 B left after the catalog slice was not itemised in that measurement). 15,886 B of that was never the player: the site's own catalog slice, a locale choice the EAGER React chunk makes at load, which phase 3 used to charge here. It is charged eager now (see phase 3), and astro.config.mjs aliases `react-compiler-runtime` to React 19's own, which drops the polyfill's unreachable fallback from the player chunk.
 *
 * 350,000 B SINCE 2026-12-13, by the main session's recommendation the operator read before
 * stepping away (logged as decision D4 in the side session's handover, open to the operator's veto).
 * The Video.js player with its locale pack and caption chunks is 297,642 B of the deferred total
 * by itself, so 300,000 B left no room for anything lazy. The product player's run families that
 * load as a chat is shown (26,996 B) are what pushes the total to 328,044 B on the budgeted pages,
 * after the showcase work was cut from 617,420 B (i18next replaced by a tested stand-in, the
 * constellation chats resolved on the server, unused families dropped). The ceiling keeps about
 * 22 KB of headroom, not room for a second heavy dependency.
 *
 * 370,000 B SINCE 2026-12-16, by operator ruling. Video.js 10.8 -> 10.9 (commit 1a6f649da0) grew the player
 * with its locale pack and caption chunks from 297,642 B to 315,916 B (player chunk 306,777 B, the largest of 53
 * locale packs 5,279 B, text-cues and parse-vtt 3,860 B), and the gate read 366,927 B on en/. The site's own chat
 * code in that total (51,011 B: QuestionChat, LiveChatDemo, the run families, the constellation mount) is
 * already behind import() and only fetched as a chat that needs it is shown, so loading it later changes when
 * it downloads, not this figure. The remaining cuts measured were patches of Video.js internals (stubbing the
 * hidden quality and audio-track menus, about 12 KB; a site-only locale loader, about 3.5 KB), ruled out by the
 * operator. The ceiling keeps about 3 KB of headroom over the measured page.
 */
const DEFERRED_CEILING = 370_000;

/**
 * The pricing page's own ceiling: its eager files AND its inline scripts. Astro inlines a small page script instead of
 * emitting a file (the comparison section's 798 B, say), so a figure of files alone would never see those grow. Measured on the 2026-12-22 build (c14b0b91b4), the same in all 13 locales: 391,878 B of files + 34,027 B
 * inline = 425,905 B. The ceiling keeps about 14 KB of headroom. The deferred ceiling is the shared one (0 B today).
 */
const PRICING_CEILING = 440_000;

/** A budgeted page that pulls in less than this is not a lean page, it is an unresolved graph. */
const MIN_BYTES = 5_000;

/**
 * Solution pages held to the homepage's ceilings, by slug. environment-cloning since
 * 2026-12-13: the first solution page to carry live islands (chat bar, run animation).
 */
const BUDGETED_SOLUTIONS = ['environment-cloning'] as const;

export interface BudgetedPage {
  locale: string;
  kind: 'home' | 'solution' | 'pricing';
  /** Relative to the dist root. Astro's default `build.format: 'directory'` (astro.config.mjs sets none), so a route is `<route>/index.html`. */
  rel: string;
}

/** Every page this gate budgets, for every declared locale. A page missing from the build is a hard error in main. */
export function budgetedPages(locales: readonly string[]): BudgetedPage[] {
  return locales.flatMap((locale): BudgetedPage[] => [
    { locale, kind: 'home', rel: path.posix.join(locale, 'index.html') },
    ...BUDGETED_SOLUTIONS.map(
      (slug): BudgetedPage => ({
        locale,
        kind: 'solution',
        rel: path.posix.join(locale, 'solutions', slug, 'index.html'),
      })
    ),
    { locale, kind: 'pricing', rel: path.posix.join(locale, 'pricing', 'index.html') },
  ]);
}

/** The page as a visitor addresses it: `/en/` for a homepage, `/en/solutions/<slug>` otherwise. */
export function pageLabel(p: BudgetedPage): string {
  return p.kind === 'home' ? `/${p.locale}/` : `/${path.posix.dirname(p.rel)}`;
}

export interface BundleMeasurement {
  page: string;
  /** The whole reachable closure: eager + deferred. Reported, never budgeted. */
  bytes: number;
  /** What a visitor downloads before interacting. THIS is what the budget applies to. */
  eagerBytes: number;
  /** JavaScript written into the HTML itself. Charged on the pricing page only, see `chargedBytes`. */
  inlineBytes: number;
  /** Behind a dynamic import: fetched only if the visitor asks. Has its own ceiling. */
  deferredBytes: number;
  files: { url: string; bytes: number; deferred: boolean; alternative?: string }[];
  missing: string[];
  /** Dynamic imports whose target is a `${...}` template: unknown bytes, so a refusal. */
  unresolvable: string[];
  /** Locale-alternative maps: what each costs as charged (its largest member) and in total. */
  alternatives: {
    importer: string;
    /** The importer was reached by static edges, so its charge is EAGER. See phase 3. */
    eager: boolean;
    members: number;
    chargedBytes: number;
    totalBytes: number;
    largest: string;
  }[];
}

/** An import edge, and whether crossing it costs the visitor bytes before they interact. */
interface Edge {
  spec: string;
  /** `import("./x")` -- fetched on demand, so it is not part of the eager cost. */
  dynamic: boolean;
  /** A template-literal specifier with `${...}` in it: its target cannot be known statically. */
  interpolated?: boolean;
}

/** Static and dynamic import specifiers of a built ES module or an inline module script.
 *
 * THE THREE REGEXES ARE DISJOINT, which is what makes the eager/deferred tag trustworthy:
 * `import(` cannot match the bare-specifier form (a paren is not a quote) and cannot match
 * `from` (no `from` keyword), so no edge is ever classified twice or missed by the split.
 */
function importSpecifiers(source: string): Edge[] {
  const out: Edge[] = [];
  for (const m of source.matchAll(/\bfrom\s*["']([^"']+)["']/g))
    out.push({ spec: m[1], dynamic: false });
  // BACKTICKS TOO, and their absence was worth every deferred byte on the page. The bundler emits dynamic imports as template literals -- import(`./TutorialVideoPlayer.<hash>.js`) -- and this matcher once accepted only `"` and `'`, so phase 2 below never started and "deferred" printed 0 B on every build, the plyr one included, against a ceiling that was therefore never consulted.
  // A template with `${...}` in it names no file; it is returned as `interpolated` so the caller can refuse it rather than score it zero.
  for (const m of source.matchAll(/\bimport\s*\(\s*(["'`])([^"'`]+)\1/g))
    out.push({ spec: m[2], dynamic: true, interpolated: m[1] === '`' && m[2].includes('${') });
  // `\s*`, NOT `\s+`, and the difference was worth 124,673 B. Rollup emits bare side-effect imports with no whitespace at all -- `import"./x.js";import"./y.js";` -- and `\s+` matched none of them. The homepage's script entry is a 129-BYTE FACADE whose only three edges are all of that form, so this walk dead-ended there and the gate reported 451,621 B while the page shipped 576,294
  // B. Note the two lines above already use `\s*`; only this one demanded a space.
  for (const m of source.matchAll(/\bimport\s*["']([^"']+)["']/g))
    out.push({ spec: m[1], dynamic: false });
  return out;
}

const LANGUAGE_NAMES = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

/** True when `key` is a language tag ICU knows by name: `de`, `pt-br`, `zh-tw`; not `open`. */
export function isLanguageTag(key: string): boolean {
  try {
    return LANGUAGE_NAMES.of(key) !== undefined;
  } catch {
    return false;
  }
}

/**
 * The dynamic imports in `source` that are KEYED ALTERNATIVES: entries of one object literal
 * whose every key is a language tag and whose every value is `() => ... import(<chunk>)`.
 * Returns each such map as a list of specifiers; a map of fewer than two is not one.
 *
 * WHY THESE ARE CHARGED AS THEIR LARGEST MEMBER, NOT THEIR SUM. Video.js's `I18nProvider`
 * ships a pack per locale as exactly this shape (`{ar:()=>l(()=>import(`./ar.<hash>.js`)),
 * ...}`) and loads the ONE for the locale it is given, which is the page's. A visitor on
 * /de/ fetches de.js and nothing else; summing all 53 packs would charge every visitor
 * 153,471 B for a choice of which they make exactly one. The largest member is the honest
 * upper bound on what that one choice costs.
 *
 * WHY THE KEYS MUST ALL BE LANGUAGE TAGS. A keyed map of lazy routes (`{ open: () => import
 * ('./dialog.js'), help: () => import('./help.js') }`) has the same syntax and its members
 * are NOT exclusive: one visitor can open both. Undercounting is the costly direction for a
 * budget, so anything not recognisably a per-locale choice is charged in full; an ICU build
 * that does not know a key charges that map in full, which fails loud rather than flattering.
 */
export function localeAlternatives(source: string): string[][] {
  const groups: string[][] = [];
  let run: { keys: string[]; specs: string[] } = { keys: [], specs: [] };
  let lastEnd = -1;
  const close = () => {
    if (run.specs.length >= 2 && run.keys.every(isLanguageTag)) groups.push(run.specs);
    run = { keys: [], specs: [] };
  };
  const ENTRY =
    /(?<=[{,])\s*([\w$]+|"[^"\\]*"|'[^'\\]*')\s*:\s*\(\s*\)\s*=>[^,;{}]*?\bimport\s*\(\s*(["'`])([^"'`$]+)\2/g;
  for (const m of source.matchAll(ENTRY)) {
    const start = m.index ?? 0;
    // Two entries belong to ONE literal only when nothing between them could end it or start a statement: the tail of the previous value (`),[])` or `),__vite__mapDeps([0,1]))`) and a comma, never a brace, a semicolon, a colon or an assignment.
    if (lastEnd >= 0 && !/^[^{};:=]*$/.test(source.slice(lastEnd, start))) close();
    run.keys.push(m[1].replace(/^["']|["']$/g, '').toLowerCase());
    run.specs.push(m[3]);
    lastEnd = start + m[0].length;
  }
  close();
  return groups;
}

/** Resolve a specifier seen inside `fromUrl` to a site-absolute URL, or null if external. */
function resolveSpecifier(spec: string, fromUrl: string): string | null {
  if (spec.startsWith('/')) return spec;
  if (spec.startsWith('./') || spec.startsWith('../')) {
    return `/${path.posix.normalize(path.posix.join(path.posix.dirname(fromUrl.slice(1)), spec))}`;
  }
  // A bare specifier or an absolute URL: not served from this build.
  return null;
}

/** The types a browser runs (the JavaScript MIME types of the HTML standard, and modules), in any letter case. */
const RUNS_AS_SCRIPT =
  /^(?:module|(?:text|application)\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))$/i;

interface ScriptTag {
  /** Undefined for an inline script. */
  src?: string;
  /** Lower case, `''` where the tag has none. */
  type: string;
  body: string;
}

/**
 * The page's scripts a browser runs. Tag and attribute names count in any letter case and with any quotes, and `data-src`
 * is no `src`. A `type` that is not JavaScript (JSON-LD, llms.txt) makes the element data, so it is left out.
 */
function runningScripts(html: string): ScriptTag[] {
  return [...html.matchAll(/<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/script\s*>/gi)]
    .map(([, attributes, body]) => {
      const pairs = attributes.matchAll(
        /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
      );
      const read = new Map(
        [...pairs].map(([, name, ...values]) => [
          name.toLowerCase(),
          values.find((v) => v !== undefined) ?? '',
        ])
      );
      return { src: read.get('src'), type: (read.get('type') ?? '').trim().toLowerCase(), body };
    })
    .filter(({ type }) => type === '' || RUNS_AS_SCRIPT.test(type));
}

/** Bytes of the page's inline scripts. */
function inlineScriptBytes(html: string): number {
  return runningScripts(html)
    .filter((s) => s.src === undefined)
    .reduce((total, s) => total + Buffer.byteLength(s.body), 0);
}

export function measurePage(dist: string, pageRel: string): BundleMeasurement {
  const html = fs.readFileSync(path.join(dist, pageRel), 'utf-8');
  const entries = new Set<string>();

  // THREE ENTRY SHAPES, and the last two are where the weight is.
  //   `src="..."`            classic scripts
  //   `component-url="..."`  the island's component chunk
  //   `renderer-url="..."`   the client renderer (React) the island boots with
  const scripts = runningScripts(html);
  const islands = html.matchAll(/(?<![\w-])(?:component-url|renderer-url)\s*=\s*"([^"]+)"/gi);
  for (const url of [...scripts.map((s) => s.src ?? ''), ...[...islands].map((m) => m[1])]) {
    if (url.startsWith('/') && /\.m?js$/.test(url)) entries.add(url);
  }
  // Inline module scripts import their chunks by URL. An inline `import()` is a deferred
  // entry, not an eager one -- the same distinction the two-phase walk below makes.
  const deferredEntries = new Set<string>();
  for (const s of scripts.filter((one) => one.type === 'module' && one.src === undefined)) {
    for (const e of importSpecifiers(s.body)) {
      if (!e.spec.startsWith('/')) continue;
      (e.dynamic ? deferredEntries : entries).add(e.spec);
    }
  }

  const missing: string[] = [];
  const unresolvable: string[] = [];
  const files: BundleMeasurement['files'] = [];

  // TWO PHASES, AND THE ORDER IS THE WHOLE POINT.
  //
  // Phase 1 walks ONLY static edges, so it reaches exactly what a visitor downloads
  // before touching anything. Phase 2 starts from the dynamic-import targets phase 1
  // collected and walks everything.
  //
  // Running eager first is what makes a chunk reachable BY BOTH ROUTES count as eager,
  // which is the conservative answer and the only honest one: a page that also imports a
  // chunk statically pays for it whether or not some other site pulls it dynamically. The
  // reverse order would let any dynamic edge anywhere launder a chunk out of the budget,
  // and this gate has already been fooled once by a measurement that flattered the page.
  //
  // A THIRD PHASE runs last for the same reason: a locale-alternative member is charged as
  // one of a choice only when NEITHER earlier phase reached it by an ordinary edge.
  const seen = new Set<string>();
  const dynamicTargets = new Set<string>(deferredEntries);
  /** group id -> member URLs, collected while phases 1 and 2 read their importers. */
  const groups = new Map<string, { importer: string; members: string[] }>();

  /** Every edge out of `url`, each tagged with the alternatives group it belongs to, if any. */
  const edgesOf = (url: string, source: string) => {
    const memberOf = new Map<string, string>();
    localeAlternatives(source).forEach((specs, i) => {
      const id = `${url}#${i}`;
      const members: string[] = [];
      for (const spec of specs) {
        const resolved = resolveSpecifier(spec, url);
        if (!resolved) continue;
        memberOf.set(resolved, id);
        members.push(resolved);
      }
      groups.set(id, { importer: url, members });
    });
    const out: { url: string; dynamic: boolean; group?: string }[] = [];
    for (const e of importSpecifiers(source)) {
      if (e.interpolated) {
        unresolvable.push(`${url}: import(\`${e.spec}\`)`);
        continue;
      }
      const resolved = resolveSpecifier(e.spec, url);
      if (!resolved) continue;
      out.push({
        url: resolved,
        dynamic: e.dynamic,
        group: e.dynamic ? memberOf.get(resolved) : undefined,
      });
    }
    return out;
  };

  const walk = (roots: Iterable<string>, deferred: boolean, collectDynamic: boolean) => {
    const stack = [...roots];
    while (stack.length > 0) {
      const url = stack.pop()!;
      if (seen.has(url)) continue;
      seen.add(url);
      const abs = path.join(dist, url.replace(/^\//, ''));
      if (!fs.existsSync(abs)) {
        missing.push(url);
        continue;
      }
      files.push({ url, bytes: fs.statSync(abs).size, deferred });
      for (const e of edgesOf(url, fs.readFileSync(abs, 'utf-8'))) {
        // An alternatives member is left for phase 3 from either phase; its group recorded it.
        if (e.group) continue;
        if (e.dynamic) {
          if (collectDynamic) dynamicTargets.add(e.url);
          else stack.push(e.url);
        } else {
          stack.push(e.url);
        }
      }
    }
  };

  walk(entries, false, true);
  // Anything phase 1 already claimed is eager and stays eager: `seen` is not reset.
  walk(dynamicTargets, true, false);

  // PHASE 3: each locale-alternative group, charged as its LARGEST member's closure. A
  // member's closure is every file it reaches by ANY edge that no earlier phase claimed, so
  // a pack importing a shared base (pt -> pt-br) is charged with that base included.
  //
  // THE CHARGE LANDS IN THE IMPORTER'S PHASE, and until 2026-11-15 every group landed in DEFERRED. That put the site's own catalog slice (`src/i18n/react.ts`, a keyed map inside the eager React chunk, awaited at the TOP LEVEL before any island renders, so fetched on every page load) under the player's deferred ceiling: 15,886 B of every-visitor cost was missing from the eager figure and counted against the click-to-play player instead.
  // A choice made by code the visitor has already downloaded is charged eager, for the reason the dual-reach rule above gives: eager is the conservative answer when the gate cannot see when an import() runs. Nothing leaves the measurement; the charge moves from one budget to the other.
  const eagerUrls = new Set(files.filter((f) => !f.deferred).map((f) => f.url));
  const alternatives: BundleMeasurement['alternatives'] = [];
  for (const [id, g] of groups) {
    const eager = eagerUrls.has(g.importer);
    const closures = g.members.map((member) => {
      const local = new Map<string, number>();
      const stack = [member];
      while (stack.length > 0) {
        const url = stack.pop()!;
        if (seen.has(url) || local.has(url)) continue;
        const abs = path.join(dist, url.replace(/^\//, ''));
        if (!fs.existsSync(abs)) {
          if (!missing.includes(url)) missing.push(url);
          local.set(url, 0);
          continue;
        }
        local.set(url, fs.statSync(abs).size);
        for (const e of edgesOf(url, fs.readFileSync(abs, 'utf-8'))) stack.push(e.url);
      }
      return { member, local, bytes: [...local.values()].reduce((a, b) => a + b, 0) };
    });
    const union = new Map<string, number>();
    for (const c of closures) for (const [u, b] of c.local) union.set(u, b);
    if (union.size === 0) continue;
    for (const [url, bytes] of union) {
      seen.add(url);
      if (bytes > 0) files.push({ url, bytes, deferred: !eager, alternative: id });
    }
    const largest = closures.reduce((a, b) => (b.bytes > a.bytes ? b : a));
    alternatives.push({
      importer: g.importer,
      eager,
      members: g.members.length,
      chargedBytes: largest.bytes,
      totalBytes: [...union.values()].reduce((a, b) => a + b, 0),
      largest: largest.member,
    });
  }

  /** Ordinary files of one phase, plus the charge of every alternatives group in that phase. */
  const sum = (deferred: boolean) =>
    files.reduce((a, f) => a + (f.deferred === deferred && !f.alternative ? f.bytes : 0), 0) +
    alternatives.reduce((a, g) => a + (g.eager === !deferred ? g.chargedBytes : 0), 0);

  return {
    page: pageRel,
    bytes: files.reduce((a, f) => a + f.bytes, 0),
    eagerBytes: sum(false),
    inlineBytes: inlineScriptBytes(html),
    deferredBytes: sum(true),
    files: files.sort((a, b) => b.bytes - a.bytes),
    missing,
    unresolvable,
    alternatives,
  };
}

export type MeasuredPage = BudgetedPage & BundleMeasurement & { label: string };

/** Measure every budgeted page that exists; `absent` lists the declared ones the build lacks. */
export function measureBudgetedPages(
  dist: string,
  locales: readonly string[]
): { absent: BudgetedPage[]; measured: MeasuredPage[] } {
  const pages = budgetedPages(locales);
  const absent = pages.filter((p) => !fs.existsSync(path.join(dist, p.rel)));
  const measured = pages
    .filter((p) => !absent.includes(p))
    .map((p) => ({ ...measurePage(dist, p.rel), ...p, label: pageLabel(p) }));
  return { absent, measured };
}

/** What a page is charged against its eager ceiling: its eager files, and on the pricing page its inline scripts too. */
function chargedBytes(m: MeasuredPage): number {
  return m.kind === 'pricing' ? m.eagerBytes + m.inlineBytes : m.eagerBytes;
}

function eagerCeiling(m: MeasuredPage, budget: number): number {
  return m.kind === 'pricing' ? PRICING_CEILING : budget;
}

/** The verdict main acts on: pages that starved (unresolved graph), and pages over either ceiling. */
export function evaluateBudgets(
  measured: MeasuredPage[],
  budget: number,
  deferredCeiling: number = DEFERRED_CEILING
): { starved: MeasuredPage[]; over: MeasuredPage[]; overDeferred: MeasuredPage[] } {
  return {
    starved: measured.filter((m) => m.eagerBytes < MIN_BYTES),
    over: measured.filter((m) => chargedBytes(m) > eagerCeiling(m, budget)),
    overDeferred: measured.filter((m) => m.deferredBytes > deferredCeiling),
  };
}

function selftest(): boolean {
  const { cases, check } = controlRecorder();

  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-budget-'));
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(dist, 'en'), { recursive: true });

  const write = (rel: string, body: string) => fs.writeFileSync(path.join(dist, rel), body);
  // A leaf chunk that is ONLY reachable transitively, and is by far the largest thing on
  // the page. This is the fixture's whole point: it stands in for react.*.js, which no
  // <script src> on the real homepage names.
  write('assets/heavy.js', `export const x = "${'x'.repeat(50_000)}";`);
  write(
    'assets/mid.js',
    'import { x } from "./heavy.js";\nimport "./dual.js";\nexport const y = x;'
  );
  // REACHABLE BY BOTH ROUTES: statically from mid.js, dynamically from facade-dyn.js.
  // It must be counted EAGER. See the laundering control below.
  write('assets/dual.js', `export const d = "${'d'.repeat(10_000)}";`);
  write('assets/island.js', 'import { y } from "./mid.js";\nexport default () => y;');
  write('assets/client.js', 'export const boot = 1;');
  // THE FACADE, and it is the shape that hid 124,673 B for as long as this gate was
  // green. Rollup emits an entry like this for an Astro page script: no whitespace, no
  // `from`, nothing but side-effect edges. The real one is 129 bytes. If the walk cannot
  // cross it, everything behind it is invisible and the gate reports a fraction of the
  // page while printing a checkmark.
  // Everything past this facade must be reachable ONLY through its no-space edges.
  // The first draft of these plants pointed at `mid.js`, which the island chain above
  // already reaches, and at a dynamic import the `import(` regex catches on its own --
  // so both passed against the very defect they were written for, and the mutant control
  // in .ci/rediacc_ci/tests/gates/test_gate_client_bundle_budget.py is what caught that.
  write('assets/facade.js', 'import"./facade-only.js";import"./facade-dyn.js";');
  write('assets/facade-only.js', `export const q = "${'q'.repeat(30_000)}";`);
  write('assets/facade-deferred.js', `export const z = "${'z'.repeat(20_000)}";`);
  write('assets/facade-dyn.js', 'import("./facade-deferred.js");import("./dual.js");');
  fs.mkdirSync(path.join(dist, 'scripts'), { recursive: true });
  write('scripts/small.js', 'console.log(1);');
  write(
    'en/index.html',
    `<html><body>
      <script src="/scripts/small.js"></script>
      <astro-island component-url="/assets/island.js" renderer-url="/assets/client.js"></astro-island>
      <script type="module">import "/assets/client.js";</script>
      <script src="/assets/facade.js"></script>
    </body></html>`
  );

  const m = measurePage(dist, 'en/index.html');
  const heavy = m.files.find((f) => f.url === '/assets/heavy.js');
  // Both plants assert on a chunk BEHIND a no-space facade. They fail on the pre-2026-09-03
  // gate, whose regex demanded whitespace after `import`, and that failure is the whole
  // reason the defect existed: the old fixture only ever wrote `import { x } from "..."`.
  check(
    'PLANT: a no-space side-effect facade (import"./x.js") is crossed, not dead-ended',
    m.files.some((f) => f.url === '/assets/facade-only.js'),
    `reached: ${m.files.map((f) => f.url).join(', ')}`
  );
  check(
    'PLANT: a dynamic import reachable ONLY through such a facade is followed',
    m.files.some((f) => f.url === '/assets/facade-deferred.js'),
    `reached: ${m.files.map((f) => f.url).join(', ')}`
  );
  const tagged = (u: string) => m.files.find((f) => f.url === u);
  check(
    'PLANT: a chunk behind import() is tagged DEFERRED, not eager',
    tagged('/assets/facade-deferred.js')?.deferred === true,
    JSON.stringify(tagged('/assets/facade-deferred.js'))
  );
  check(
    'PLANT: the eager total EXCLUDES it -- this is the discriminating assertion',
    m.eagerBytes < m.bytes && m.eagerBytes + m.deferredBytes === m.bytes,
    `eager=${m.eagerBytes} deferred=${m.deferredBytes} total=${m.bytes}`
  );
  // THE LAUNDERING CONTROL. Without phase ordering, any dynamic edge anywhere would move
  // a chunk out of the eager budget even when the page also imports it statically. That
  // would let the budget be defeated by adding an import() nobody calls, so it is proven
  // on a fixture rather than argued.
  check(
    'CONTROL: a chunk reachable BOTH statically and dynamically counts as EAGER',
    tagged('/assets/dual.js')?.deferred === false,
    JSON.stringify(tagged('/assets/dual.js'))
  );
  check(
    'PLANT: a chunk reachable ONLY through two levels of import is counted',
    Boolean(heavy),
    JSON.stringify(m.files.map((f) => f.url))
  );
  check(
    'the total is the sum of the whole graph, not of the <script src> tags',
    m.bytes > 50_000,
    String(m.bytes)
  );
  check(
    'an island component-url is an entry point',
    m.files.some((f) => f.url === '/assets/island.js')
  );
  check(
    'a renderer-url is an entry point',
    m.files.some((f) => f.url === '/assets/client.js')
  );
  check(
    'a classic script tag is an entry point',
    m.files.some((f) => f.url === '/scripts/small.js')
  );
  check('nothing is double counted', new Set(m.files.map((f) => f.url)).size === m.files.length);
  check('nothing resolved is reported missing', m.missing.length === 0, JSON.stringify(m.missing));

  // The measured figure must sit strictly between the two budgets the real gate could be
  // given, so the `bytes > budget` comparison in main() has a true and a false case on
  // this very fixture rather than only on the repo's build.
  check(
    'the fixture measures ABOVE a tight budget (the fire case)',
    m.bytes > 40_000,
    String(m.bytes)
  );
  check(
    'the fixture measures BELOW a loose budget (the pass case)',
    m.bytes < 10_000_000,
    String(m.bytes)
  );

  // An external script must not be counted or reported as missing.
  write(
    'en/external.html',
    '<html><body><script src="https://plausible.example.com/js/p.js"></script></body></html>'
  );
  const ext = measurePage(dist, 'en/external.html');
  check(
    'a third-party script is neither counted nor reported missing (control)',
    ext.bytes === 0 && ext.missing.length === 0,
    JSON.stringify(ext)
  );

  // A referenced chunk that does not exist must be LOUD, not silently zero.
  write('en/broken.html', '<html><body><script src="/assets/gone.js"></script></body></html>');
  check(
    'a referenced chunk that is absent is reported, not counted as zero',
    measurePage(dist, 'en/broken.html').missing.includes('/assets/gone.js')
  );

  // BACKTICK DYNAMIC IMPORTS AND LOCALE ALTERNATIVES. Every edge out of loc-entry.js into the deferred graph is a template literal, which is what the real bundler emits; under the quote-only matcher this page measured 0 B deferred, exactly as every real build did.
  const size = (rel: string) => fs.statSync(path.join(dist, rel)).size;
  write('assets/loc-entry.js', 'import"./fr.js";const go=()=>import(`./loc-player.js`);');
  write(
    'assets/loc-player.js',
    'var me={de:()=>l(()=>import(`./de.js`),[]),fr:()=>l(()=>import(`./fr.js`),[]),' +
      '"pt-br":()=>l(()=>import(`./pt-br.js`),[]),pt:()=>l(()=>import(`./pt.js`),__vite__mapDeps([0,1]))};' +
      'var routes={open:()=>import(`./dialog.js`),help:()=>import(`./help.js`)};' +
      'var mixed={de:()=>import(`./mixed-a.js`),open:()=>import(`./mixed-b.js`)};'
  );
  write('assets/de.js', `export default "${'d'.repeat(4_000)}";`);
  write('assets/fr.js', `export default "${'f'.repeat(3_000)}";`);
  write('assets/pt-br.js', `export default "${'b'.repeat(2_000)}";`);
  // pt is the LARGEST CLOSURE (3,000 + pt-br's 2,000) but not the largest FILE (de), so a
  // charge of de's size would mean the member's own imports were never followed.
  write('assets/pt.js', `import b from "./pt-br.js";export default b+"${'p'.repeat(3_000)}";`);
  write('assets/dialog.js', `export default "${'o'.repeat(5_000)}";`);
  write('assets/help.js', `export default "${'h'.repeat(6_000)}";`);
  write('assets/mixed-a.js', `export default "${'a'.repeat(700)}";`);
  write('assets/mixed-b.js', `export default "${'m'.repeat(800)}";`);
  write('en/locale.html', '<html><body><script src="/assets/loc-entry.js"></script></body></html>');
  const loc = measurePage(dist, 'en/locale.html');
  const locTag = (u: string) => loc.files.find((f) => f.url === u);
  check(
    'PLANT: a backtick dynamic import (import(`./x.js`)) is followed and tagged DEFERRED',
    locTag('/assets/loc-player.js')?.deferred === true,
    JSON.stringify(loc.files.map((f) => f.url))
  );
  // A placeholder when no group was found, so the checks below report FAIL rather than throw.
  const g = loc.alternatives[0] ?? {
    importer: '',
    members: 0,
    chargedBytes: -1,
    totalBytes: -1,
    largest: '',
  };
  const ptClosure = size('assets/pt.js') + size('assets/pt-br.js');
  check(
    'PLANT: a locale-keyed import map is ONE choice, charged as its largest member closure',
    loc.alternatives.length === 1 &&
      g.members === 4 &&
      g.largest === '/assets/pt.js' &&
      g.chargedBytes === ptClosure,
    JSON.stringify(loc.alternatives)
  );
  check(
    'CONTROL: a member the page ALSO imports statically stays EAGER and outside the choice',
    locTag('/assets/fr.js')?.deferred === false && !locTag('/assets/fr.js')?.alternative,
    JSON.stringify(locTag('/assets/fr.js'))
  );
  const fullyCharged =
    size('assets/loc-player.js') +
    size('assets/dialog.js') +
    size('assets/help.js') +
    size('assets/mixed-a.js') +
    size('assets/mixed-b.js');
  check(
    'CONTROL: a keyed map whose keys are not ALL language tags is charged in FULL, member by member',
    loc.deferredBytes === fullyCharged + ptClosure,
    `deferred=${loc.deferredBytes} expected=${fullyCharged + ptClosure}`
  );
  check(
    'the reachable closure still counts every pack, charged or not',
    loc.bytes === loc.eagerBytes + fullyCharged + g.totalBytes &&
      g.totalBytes === size('assets/de.js') + ptClosure,
    `bytes=${loc.bytes} eager=${loc.eagerBytes} total=${g.totalBytes}`
  );
  check(
    'CONTROL: a locale map inside a DEFERRED importer is charged to DEFERRED',
    g.eager === false && locTag('/assets/pt.js')?.deferred === true,
    JSON.stringify({ group: g, pt: locTag('/assets/pt.js') })
  );

  // AN EAGER IMPORTER'S LOCALE MAP. The shape of `src/i18n/react.ts`: the keyed catalog map sits in a chunk the page loads statically and is awaited before any island renders, so its charge is eager. Until 2026-11-15 the gate charged it to DEFERRED, under the player's ceiling, and the eager figure was short by the largest catalog.
  write(
    'assets/cat-entry.js',
    'var cat={de:()=>l(()=>import(`./cat-de.js`),[]),ru:()=>l(()=>import(`./cat-ru.js`),[])};await cat.de();'
  );
  write('assets/cat-de.js', `export default "${'c'.repeat(1_500)}";`);
  write('assets/cat-ru.js', `export default "${'r'.repeat(2_500)}";`);
  write(
    'en/catalog.html',
    '<html><body><script src="/assets/cat-entry.js"></script></body></html>'
  );
  const cat = measurePage(dist, 'en/catalog.html');
  const cg = cat.alternatives[0];
  check(
    'PLANT: a locale map inside an EAGER importer is charged to EAGER, at its largest member',
    cat.alternatives.length === 1 &&
      cg.eager === true &&
      cat.eagerBytes === size('assets/cat-entry.js') + size('assets/cat-ru.js') &&
      cat.deferredBytes === 0,
    JSON.stringify({ eager: cat.eagerBytes, deferred: cat.deferredBytes, groups: cat.alternatives })
  );
  check(
    'PLANT: its members are tagged eager, so no report lists them as deferred chunks',
    cat.files.filter((f) => f.alternative).every((f) => f.deferred === false),
    JSON.stringify(cat.files)
  );
  check(
    'isLanguageTag knows a region tag and refuses a route name',
    isLanguageTag('zh-tw') &&
      isLanguageTag('pt-br') &&
      !isLanguageTag('open') &&
      !isLanguageTag('app')
  );
  write('assets/interp.js', 'const f=(n)=>import(`./packs/${n}.js`);');
  write('en/interp.html', '<html><body><script src="/assets/interp.js"></script></body></html>');
  check(
    'an interpolated dynamic import is reported as UNRESOLVABLE, not scored zero',
    measurePage(dist, 'en/interp.html').unresolvable.length === 1
  );

  // THE SOLUTION PAGE IS BUDGETED (2026-12-13), proven through the path main takes: the page list, the measurement and the verdict. An under-budget homepage beside an over-budget solution page at the REAL dist path; a gate that lists homepages only reports nothing over and passes.
  const sdist = path.join(dist, 'solution-control');
  const swrite = (rel: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(sdist, rel)), { recursive: true });
    fs.writeFileSync(path.join(sdist, rel), body);
  };
  swrite('assets/home.js', `export const h = "${'h'.repeat(6_000)}";`);
  swrite('assets/island-heavy.js', `export const s = "${'s'.repeat(60_000)}";`);
  swrite('en/index.html', '<html><body><script src="/assets/home.js"></script></body></html>');
  swrite(
    'en/solutions/environment-cloning/index.html',
    '<html><body><astro-island component-url="/assets/island-heavy.js"></astro-island></body></html>'
  );
  // The pricing page: its files alone are under its ceiling, and only its inline script puts it over.
  swrite('assets/pricing.js', `export const p = "${'p'.repeat(PRICING_CEILING - 1_000)}";`);
  const pricingPage = (inline: number) =>
    swrite(
      'en/pricing/index.html',
      `<html><body><script type="application/ld+json">{"d":"${'d'.repeat(5_000)}"}</script>` +
        `<script src="/assets/pricing.js"></script><script type="module">var i="${'i'.repeat(inline)}";</script></body></html>`
    );
  pricingPage(100);
  const sol = measureBudgetedPages(sdist, ['en']);
  const verdict = evaluateBudgets(sol.measured, 40_000, 300_000);
  check(
    'CONTROL: an over-budget /en/solutions/environment-cloning is reported over the ceiling beside an under-budget homepage',
    sol.absent.length === 0 &&
      verdict.starved.length === 0 &&
      verdict.over.length === 1 &&
      verdict.over[0].label === '/en/solutions/environment-cloning' &&
      verdict.over[0].rel === 'en/solutions/environment-cloning/index.html',
    JSON.stringify({
      absent: sol.absent,
      measured: sol.measured.map((p) => [p.label, p.eagerBytes]),
      over: verdict.over.map((p) => p.label),
    })
  );
  const inline = (attributes: string) => inlineScriptBytes(`<script${attributes}>12345</script>`);
  const counted = ['', ' type=""', ' type="Module"', ' TYPE=text/ECMAScript', ' data-src="/a.js"'];
  const skipped = [
    ' src="/a.js"',
    ' SRC=/a.js',
    ' type="application/ld+json"',
    ' type="text/plain"',
  ];
  check(
    'CONTROL: an inline script counts in every spelling a browser runs, data-src included; an external one and data do not',
    counted.every((a) => inline(a) === 5) && skipped.every((a) => inline(a) === 0),
    JSON.stringify([...counted, ...skipped].map((a) => [a, inline(a)]))
  );
  // The entry walk reads the same tags: every spelling of an external and a module script, and no `data-src`.
  const entriesOf = (tag: string) => {
    swrite('en/spelling.html', `<html><body>${tag}</body></html>`);
    const { eagerBytes, deferredBytes } = measurePage(sdist, 'en/spelling.html');
    return [eagerBytes > 0, deferredBytes > 0].join();
  };
  const spelled: [string, string][] = [
    ['<script src="/assets/home.js"></script>', 'true,false'],
    ["<SCRIPT defer SRC='/assets/home.js'></SCRIPT>", 'true,false'],
    ['<script src=/assets/home.js></script>', 'true,false'],
    ['<script data-src="/assets/home.js"></script>', 'false,false'],
    ['<img data-src="/assets/home.js">', 'false,false'],
    ['<script type="module">import "/assets/home.js";</script>', 'true,false'],
    ["<script TYPE='Module'>import('/assets/home.js');</script>", 'false,true'],
    ['<script type="application/json">import "/assets/home.js";</script>', 'false,false'],
  ];
  check(
    'CONTROL: an entry is found in every spelling of its tag, eager or deferred, and data-src is none',
    spelled.every(([tag, expected]) => entriesOf(tag) === expected),
    JSON.stringify(spelled.map(([tag]) => [tag, entriesOf(tag)]))
  );
  pricingPage(2_000);
  const pricingOver = evaluateBudgets(measureBudgetedPages(sdist, ['en']).measured, 100_000).over;
  check(
    'CONTROL: a pricing page over its ceiling only by its inline script is reported over, and passed before it grew',
    !verdict.over.some((p) => p.kind === 'pricing') &&
      pricingOver.length === 1 &&
      pricingOver[0].label === '/en/pricing' &&
      pricingOver[0].eagerBytes < PRICING_CEILING,
    JSON.stringify(pricingOver.map((p) => [p.label, p.eagerBytes, p.inlineBytes]))
  );
  // A declared locale whose solution page was never built is ABSENT, not a page that scores zero.
  const gone = measureBudgetedPages(sdist, ['en', 'de']);
  check(
    'CONTROL: a declared locale missing its solution or pricing page is listed absent, like a missing homepage',
    gone.absent.map(pageLabel).join(',') === '/de/,/de/solutions/environment-cloning,/de/pricing',
    JSON.stringify(gone.absent)
  );

  const passed = controlsPass(cases);
  fs.rmSync(dist, { recursive: true, force: true });
  return passed;
}

function main(): void {
  const argv = process.argv.slice(2);
  const arg = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };

  if (argv.includes('--selftest')) process.exit(selftest() ? 0 : 1);
  if (!argv.includes('--skip-control') && !selftest()) process.exit(1);

  const dist = path.resolve(arg('--dist') ?? path.join(REPO_ROOT, DEFAULT_DIST));
  const budget = Number(arg('--budget') ?? DEFAULT_BUDGET);

  if (!fs.existsSync(dist)) {
    console.error(
      `✗ Refusing to run: no build output at ${dist}. Run \`npm run build:www\` first.\n` +
        `  An absent build weighs nothing, which is not the same as a light page.`
    );
    process.exit(1);
  }

  // The locale universe is @rediacc/locales. A budgeted page (homepage, solution page or pricing page) missing for a declared locale is a hard error: scoring zero for a locale nobody built reads exactly like scoring well.
  const { absent, measured } = measureBudgetedPages(dist, SITE_LOCALES);
  if (absent.length > 0) {
    console.error(
      `✗ Refusing to run: ${absent.length} declared page(s) are missing from the build: ` +
        `${absent.map((a) => `${pageLabel(a)} (${a.rel})`).join(', ')}.`
    );
    process.exit(1);
  }

  const { starved, over, overDeferred } = evaluateBudgets(measured, budget);
  if (starved.length > 0) {
    console.error(
      `✗ Refusing to run: ${starved.length} page(s) resolved to under ${MIN_BYTES} bytes of ` +
        `JavaScript (${starved.map((s) => `${s.label}=${s.eagerBytes}`).join(', ')}).\n` +
        `  The import graph did not resolve; a near-zero figure is a broken measurement, not ` +
        `a lean page.`
    );
    process.exit(1);
  }

  const missing = measured.flatMap((m) => m.missing.map((u) => `${m.label}: ${u}`));
  // A dynamic import whose target is a `${...}` template has unknown bytes, and unknown is not light.
  const unresolvable = [...new Set(measured.flatMap((m) => m.unresolvable))];
  if (unresolvable.length > 0) {
    console.error(
      `✗ ${unresolvable.length} dynamic import(s) name no file (a \`\${...}\` template), so their bytes are UNKNOWN:`
    );
    printTruncated(unresolvable, { limit: 10 });
    console.error(
      '\n  Unknown is not zero. Give the import a literal specifier per target, or teach this gate the shape.'
    );
    process.exit(1);
  }
  if (over.length === 0 && overDeferred.length === 0 && missing.length === 0) {
    const heaviest = (pages: MeasuredPage[]) =>
      pages.reduce((a, b) => (chargedBytes(a) > chargedBytes(b) ? a : b));
    const worst = heaviest(measured.filter((m) => m.kind !== 'pricing'));
    const pricing = heaviest(measured.filter((m) => m.kind === 'pricing'));
    const worstDef = measured.reduce((a, b) => (a.deferredBytes > b.deferredBytes ? a : b));
    console.log(
      `✓ Every budgeted page (homepage and solution page, every locale) is within the ${budget.toLocaleString()} B eager budget ` +
        `(worst: ${worst.label} at ${worst.eagerBytes.toLocaleString()} B across ` +
        `${worst.files.filter((f) => !f.deferred && !f.alternative).length} file(s) ` +
        `plus ${worst.alternatives.filter((a) => a.eager).length} eager locale choice(s)).`
    );
    console.log(
      `✓ The pricing page, every locale, is within its ${PRICING_CEILING.toLocaleString()} B ceiling ` +
        `(worst: ${pricing.label} at ${chargedBytes(pricing).toLocaleString()} B = ` +
        `${pricing.eagerBytes.toLocaleString()} B of eager files + ${pricing.inlineBytes.toLocaleString()} B inline).`
    );
    const defFiles = worstDef.files.filter((f) => f.deferred && !f.alternative);
    console.log(
      `✓ Deferred (behind an import(), fetched only on interaction): worst is ` +
        `${worstDef.label} at ${worstDef.deferredBytes.toLocaleString()} B ` +
        `(${defFiles.length} file(s), largest ${defFiles[0]?.url ?? 'none'}), ceiling ` +
        `${DEFERRED_CEILING.toLocaleString()} B. Full closure ` +
        `${worstDef.bytes.toLocaleString()} B -- reported, not budgeted.`
    );
    for (const a of worstDef.alternatives)
      console.log(
        `  Locale alternatives in ${a.importer} (${a.eager ? 'EAGER' : 'deferred'}): ${a.members} pack(s), ${a.totalBytes.toLocaleString()} B ` +
          `in the graph, charged ${a.chargedBytes.toLocaleString()} B (the largest, ${a.largest}): ` +
          `a visitor loads the one for the page's locale.`
      );
    console.log(
      `  Blind spot: this counts what the graph makes REACHABLE. It cannot see whether a ` +
        `deferred chunk is in practice fetched by every visitor anyway; that is a property ` +
        `of the hydration trigger, which scripts/gates/check-player-css-scope.ts pins separately.`
    );
    return;
  }

  if (missing.length > 0) {
    console.error(`✗ ${missing.length} referenced chunk(s) do not exist in the build:`);
    printTruncated(missing, { limit: 10 });
    console.error('');
  }

  if (overDeferred.length > 0) {
    console.error(
      `✗ ${overDeferred.length} of ${measured.length} budgeted page(s) exceed the ` +
        `${DEFERRED_CEILING.toLocaleString()} B DEFERRED ceiling:\n`
    );
    for (const m of overDeferred.sort((a, b) => b.deferredBytes - a.deferredBytes)) {
      const chunks = m.files.filter((f) => f.deferred && !f.alternative);
      console.error(
        `  ${m.label}  ${m.deferredBytes.toLocaleString()} B = ${chunks.length} chunk(s)` +
          m.alternatives
            .filter((a) => !a.eager)
            .map(
              (a) =>
                ` + ${a.chargedBytes.toLocaleString()} B (the largest of ${a.members} locale packs)`
            )
            .join('')
      );
      printTruncated(chunks, {
        limit: 5,
        indent: '      ',
        format: (f) => `${f.bytes.toLocaleString()} B  ${f.url}`,
      });
    }
    console.error(
      `\n  Deferred is not free -- it is paid by whoever interacts. This ceiling exists so\n` +
        `  moving weight behind an import() is a decision with a limit, not an escape hatch.\n`
    );
  }

  if (over.length > 0) {
    console.error(
      `✗ ${over.length} of ${measured.length} budgeted page(s) exceed the ` +
        `EAGER decoded-JavaScript budget (${budget.toLocaleString()} B; pricing ${PRICING_CEILING.toLocaleString()} B):\n`
    );
    for (const m of over.sort((a, b) => chargedBytes(b) - chargedBytes(a))) {
      console.error(
        `  ${m.label}  ${chargedBytes(m).toLocaleString()} B eager${m.kind === 'pricing' ? ` (${m.inlineBytes.toLocaleString()} B of it inline)` : ''}  ` +
          `(${(chargedBytes(m) / eagerCeiling(m, budget)).toFixed(2)}x budget, ` +
          `${m.files.filter((f) => !f.deferred && !f.alternative).length} file(s); ` +
          `+${m.deferredBytes.toLocaleString()} B deferred)`
      );
    }
    const worst = over.reduce((a, b) => (chargedBytes(a) > chargedBytes(b) ? a : b));
    console.error(`\n  Largest EAGER chunks on ${worst.label}:`);
    for (const f of worst.files.filter((f) => !f.deferred && !f.alternative).slice(0, 5)) {
      console.error(`    ${f.bytes.toLocaleString()} B  ${f.url}`);
    }
    for (const a of worst.alternatives.filter((g) => g.eager)) {
      console.error(
        `    ${a.chargedBytes.toLocaleString()} B  the largest of ${a.members} locale packs in ${a.importer}`
      );
    }
    console.error(
      `\n  Eager is everything a visitor downloads before interacting, including a locale choice\n` +
        `  an eagerly loaded chunk makes. Move weight behind an interaction, or remove it.`
    );
  }
  process.exit(1);
}

main();
