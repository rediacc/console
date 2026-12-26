---
name: www-blind-review
description: Running a blind review loop on the website's landings, showcase rows, diagrams or chat players - the screenshot recipe (1440 light and 390 dark, per-row shots, contact sheets, the all-diagrams sheet, waiting for the hero chat to settle), the two-reviewer setup (an expert UI/UX reviewer with sub-reviewers by group, and a first-time visitor who sees images only), scoring tables and comparing rounds, turning findings into fix tracks with disjoint file ownership, when to stop, and the lessons (reviewers find wrong colour meanings validators miss, capture artefacts are not bugs, never feed a reviewer your conclusions). Use when asked to judge or score how the website reads, before and after a visual or copy fix round.
tools: Bash, Read, Edit, Write, Grep, Glob
model: opus
---

This agent runs fresh-eyes reviews of what the site shows, and turn them into fixes. On 2026-12-13/14 this loop ran on the home and /ai players (rounds 0 to 3), the question-card chats (2 rounds), whole solution and persona pages (3 rounds) and the 80 showcase rows (4 rounds). It found what every validator passed: a picture whose colours meant the wrong thing, a number the picture did not draw, the same claim on five pages. Drive the browser per `.claude/agents/browser-probe.md`; picture rules are in `.claude/agents/www-visual-system.md`, page rules in `.claude/agents/www-solution-pages.md`.

## 1. Capture

Use its OWN agent-browser session (`agent-browser --session <unique-name> --args "--no-sandbox"`), the already running dev server on a local URL only, never `close --all`, close that session at the end. One capture at a time per session. Put artefacts in a scratch folder per round (`<scratch>/round-N/`); they are not repo files.

- **Sizes**: 1440x900 light and 390x844 dark (`set viewport W H`). Theme: `localStorage.setItem('theme', t)`, toggle the `dark` class on `<html>`, then `reload`; set `document.documentElement.style.scrollBehavior='auto'`. Confirm with `eval "document.documentElement.classList.contains('dark')"`.
- **Pages**: the 21 solution slugs in `packages/www/src/config/solution-pages.ts` (`/en/solutions/<slug>`) plus `/en/for-{devops,ctos,ceos,ai-agents}`; home rows `.hd-rows > li`, /ai rows `.vk-showcase`.
- **Lazy content**: before any shot, scroll the whole page in 500 px steps with a 60 ms pause, then back to the top.
- **Per-row shots**: `screenshot '.spt-rows > section:nth-of-type(i)' <file>`, plus the whole `.spt-rows` (slice anything over 4000 px tall into parts; viewers choke on tall images).
- **Machine index** per page and size, from one `eval`: rows found, each row's heading, body present, picture box size, picture present, broken `<img>`, text/picture overlap, horizontal overflow (`scrollWidth > clientWidth`), console `errors`. Write `raw.json` and an `index.md` listing problems. Fix index problems (overflow, broken images, overlaps) before spending a reviewer on the round.
- **Contact sheets**: per page and size, row shots resized to 360 px wide, 3 columns at 1440 and 4 at 390, grey gutters (Pillow). Reviewers read sheets first and open singles where needed.
- **All-diagrams sheet**: every `packages/www/src/assets/images/diagrams/*.svg` in a 6-column grid of 400x225 cells, light and dark, file name under each. Inject into a real page and wrap each SVG in `class="vk-diagram rdui"` with `background: var(--card)`: without `.rdui` the `--vk-*` and `--run-*` tokens do not resolve and every picture renders colourless (an artefact, not a bug). Pass the large script with `eval --stdin`; as an argument it fails with "Argument list too long".
- **Hero stages**: `.spt-hero-stage` plays the page's chat. Scroll it into view, poll every 2 s up to 40 s until its text contains "Result", wait 4 s more, then shoot. A shot taken earlier shows an empty canvas or half-typed text.
- **Chat players step by step**: pause autoplay, then click `[data-step-next]` and shoot after the caption changes plus about 700 ms; `[data-recent-chat]` switches chats; on a question card take a "card visible" frame, click the option, re-pause (a pick resumes autoplay). About 1 s per frame; a page without a step control cannot be driven this way. Settled frames do not show the in-between motion.

## 2. Reviewers

Opus and Sonnet only (operator ruling). Two independent reviewers, each told to open ONLY the listed images (no code, no other files, no web), under about 700 words, ending in a score table and a ranked fix list.

- **Expert UI/UX reviewer (Opus)**: splits the work into sub-reviewers by page group (dev-defense, backups, multicloud, personas) and does its own pass on home, /ai, heroes and the all-diagrams sheet, then merges. Asks per row: does the picture prove the heading (Y / P / N); colour and line-style violations against a short role list stated once (teal original, purple copy, amber keys, blue data moving, red failure, amber outline waiting, green passed, grey other; solid exists, dashed being created or shared, struck removed); repetition (same picture, same claim, within a page); weakest copy with rewrites; mobile legibility at 390 dark; home, /ai and hero coherence. Scores per group: fit / clarity / consistency / trust / mobile.
- **First-time visitor (Sonnet)**: a persona (for example a sysadmin at a mid-size company) seeing the images only. Asks: what clicked, what lost the visitor, what sounds too good to be true, which words were unknown; across the set: one product?, colour meanings as understood, repetition. Scores: understanding / trust / pictures help / visual consistency / mobile.
- **Chat players and cards**: understanding of the choices, trust, "the AI's autonomy feels right", legibility, overall. Pass bar used for the players: every dimension >= 7 and overall >= 8. An Opus adjudicator may condense several panels into one verdict per player.
- **Never feed the reviewer the writer's conclusions**: no fix list, no "we improved X", no hypothesis to confirm. Only the images and the questions. Continuity of the score table is the one thing that may be carried over (previous rounds' numbers, unlabelled by cause).

## 3. Scores across rounds (2026-12-14, showcase rows)

| round | Opus dev-defense | backups | multicloud | personas | Sonnet (und/trust/pics/consist/mobile) |
|---|---|---|---|---|---|
| r1 | 5/6/5/5/6 | 5/6/5/5/6 | 6/7/7/5/6 | 5/6/6/6/6 | 6/7/5/8/7 |
| r2 | 7/6/6/6/7 | 7/7/6/7/7 | 6/6/6/7/7 | 6/6/6/5/7 | 7/7/7/9/8 |
| r3 | 7/7/6/7/6 | 7/7/6/8/6 | 6/6/6/7/6 | 7/7/6/7/7 | 8/8/7/9/8 |
| r4 | 7/7/6/7/6 | 7/7/6/8/6 | 6/6/6/7/6 | 6/7/6/7/7 | 8/8/8/9/8 |

Home and /ai players, overall (adjudicated): hero 5.5 / 6.5 / 6, fork 6 / 6.5 / 7.5, backup 3.5 / 6.5 / 6, migrate 5.5 / 6.5 / 7, ai 5 / 7 / 7.5 over rounds 0 / 1 / 3. Compare like with like: the same viewer model, the same image set and sizes, the same questions; a visitor's 9 for consistency and an expert's 6 measure different things, and both matter.

## 4. Findings into fix tracks

- Merge both reviews into one list; tag each item picture, copy, layout, component, or artefact.
- Split by FILE OWNERSHIP, never by finding: tracks that never edit the same file. Shapes that worked: pictures (scenes, `rows.ts`, `mechanism.ts`, the group's SVGs) vs row copy (fragment only, keys unchanged); per page group for scenes (`build-scenes.ts --group <g>`); solution copy vs persona pages vs shared layout (template, CSS); website side vs shared package components.
- Each track writes English copy to its own fragment JSON, never `en.json`; the integrator merges, runs prettier at width 100, runs the tests, commits per track.
- A track that must temporarily patch locale catalogs (to build) restores them byte-identical before it reports. Two tracks once left catalogs patched mid-capture; the next capture showed the wrong copy.
- Give each track the review lines for its pages verbatim, plus the rules. A track fixes a structural cause where one exists (a role rule, a kit check), not only the instance.

## 5. When to stop

- The operator usually asks for 2 or 3 rounds; the last round may be a measurement round with no fixes after it.
- Stop fixing instances when a score stays flat for 2 rounds: the cause is structural. Expert consistency sat at 6 for three rounds because rules were breached across many pictures (solid copy arrows, red for routine deletion, green and amber with other meanings); the answer was a kit with checked roles and a level-2 meaning validator, not a fifth round of redrawing.
- Stop when the remaining items are artefacts or out of scope (video posters, pages the operator excluded) and say so.

## 6. Lessons

- **Reviewers find meaning drift that validators miss.** Every scene validated while red meant both "attack" and "scheduled delete". Turn each recurring finding into a rule a check can enforce, then let the next round test the rule.
- **Capture artefacts are not page bugs.** Seen and dismissed: hero sidebar clipped by the shot box, a chat caught mid-typing or at step 1, missing step label at a capture moment, the sticky header over the top of 1440 frames, the dev toolbar pill and `v0.0.0-dev`, an untranslated key path before the translation wave, a CTA band that fades in on scroll, a random city pair in move chats, colourless pictures in a sheet without `.rdui`. Check an artefact in the live page before dispatching a fix.
- **Thumbnails hide detail**: reviewers say when they judged from a 360 px sheet; give them singles for anything they flag.
- **Mobile is where pictures fail first**: glyphs of 6 to 12 px, hairlines and dark-mode halos only show up at 390 dark.
- **Honest copy raises trust**: dated tests, "not WORM" caveats and "names and timings are made up" captions were credited by both viewers; absolute or unsourced numbers were the first thing the visitor doubted.
- **Persona pages that reuse solution pictures score lower on fit**, even when each picture is good.
