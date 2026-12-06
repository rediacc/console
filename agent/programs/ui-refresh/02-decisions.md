# 02. Decisions

Three layers, in order of precedence: the operator rulings (with their ASKED minutes), then the owner decisions of the brief, then the stack mapping and the inherited repo rules. A ruling overrides an owner decision where the two differ; both override the brief's text (`package/`). Do not relitigate. Cite a ruling by its ASKED minute.

## Owner decisions (from the brief)

The product owner answered these on 2026-12-06, picking from the options listed in `package/docs/02-decisions.md`, which keeps the rejected options so nobody reopens them. "(A)" marks the brief's own assumption. A decision marked overridden or amended yields to a ruling below.

### Themes

| # | Question | Chosen | Plan |
|---|---|---|---|
| T1 | How many switches for appearance? | One Theme list, VS Code style: System, Light, Dark, then "Dark styles" and "Light styles" | app chrome AC5 |
| T2 | Where does it live? | A submenu in the bottom-left user menu, built like Language (row: palette icon, "Theme", current value) | app chrome AC5 |
| T3 | Which styles? | Watcher, Watcher · Red (dark), Phosphor, Phosphor · Amber, Grid, Macrodata, Haze (dark); Skytower, Warmth (light) | themes TH1, app chrome AC4 |
| T4 | Watcher · Red light or dark? | Dark | app chrome AC4 |
| T5 | Watcher's corner brackets | Keep | themes TH1 |
| T6 | Rename Skytower or Macrodata? | No, ordinary words | app chrome AC4 |
| T7 | Film or show names anywhere? | Never (UI, code, docs) | all |
| T8 | Translate theme names? | No; only System, Light, Dark and the section labels are translated | app chrome AC7, AC8 |
| T9 | Run objects across themes | Colour + shape + label in every theme; monochrome allowed because shape and label carry the meaning | themes TH2 |
| T10 | Where is the theme stored? | (A) Per-account preference with this device's choice as a fallback. **Overridden** by ASKED:2026-12-06T09:16Z: this device only | app chrome AC5 |
| T11 | Run-marker legend in the menu | No | app chrome AC5 |

### Chat: simple by default

| # | Question | Chosen | Plan |
|---|---|---|---|
| C1 | Global Simple/Advanced toggle? | No; everything simple, advanced one click away | all chat boxes |
| C2 | How a finished run card looks | Compact for the latest run; older runs fold to one line | chat CS3 |
| C3 | The repeated question and "Ask" badge | Remove both | chat CS2 |
| C4 | Card details | Tabs always visible: Result (default) · Steps · `<time>` · Output | chat CS2 |
| C5 | Tab names | Result · Steps · Output | chat CS2 |
| C6 | The step timings dialog | Keep, opened by a "Breakdown" button at the right of the tab row | chat CS2 |
| C7 | Copy for Output | A "Copy" button on the Output tab; "Copy (partial)" when only the tail exists | chat CS2, store RS0, RS4 |
| C8 | Result tables | Merged columns (Repo · State · Used), all rows; near-full highlight at 70% or more | chat CS4 |
| C9 | Prose after a table result | Interpret only: counts, exceptions, a suggested next step | chat CS1 |
| C10 | Failed, retrying or cancelled runs | Open on Steps at the failing step, error inline; never fold | chat CS2, CS3 |
| C11 | While running | The Result tab shows the run animation; the result replaces it at the end, with "Show animation" to replay | chat CS2 |
| C12 | "Used in this session" side panel | Remove completely with its header toggle. **Amended** by ASKED:2026-12-06T09:27Z: its parts move first | chat CS6, CS9, CS8 |
| C13 | Approvals | Asked in the chat (Allow once / Always here / Deny); after "Always", a chip "Auto-approve: N commands" opens the list with a revoke per command. **Amended** by ASKED:2026-12-06T09:27Z | chat CS6 |
| C14 | The Profile and Model dropdowns | One square settings button, menu rows Profile › and Model › as side submenus; older models folded under "Older models (n)" | chat CS7 |

### App chrome

| # | Question | Chosen | Plan |
|---|---|---|---|
| A1 | Sidebar width | 288px (measured on claude.ai at the same window size); 256px before | app chrome AC1 |
| A2 | Chevrons on the workspace and user menus | A single down chevron | app chrome AC1 |
| A3 | Floating "Install app" box | Into the user menu as "Install app" above Sign out, only while installing is possible | app chrome AC2 |
| A4 | The lock label plus the lock button | One chip `● v1321` (filled dot unlocked, hollow locked) opening a small menu: title, status with the auto-lock note, "Lock now". **Amended** by ASKED:2026-12-06T09:10Z | app chrome AC3 |

### Package

| # | Question | Chosen |
|---|---|---|
| P1 | Contents | One zip: themes, the chat work, findings, plan conflicts, with code samples because the real source differs from the preview |
| P2 | Plans | Draft plans (`package/plans/`) in the repo format, plus the edits existing plans need. The drafts are superseded by the four approved plans; their edits list is carried by the correction lines in `03-execution-guide.md` |

## Operator rulings

Each was recorded by the intake session with its ASKED minute (read from `date -u`); the full log is `.ci/cache/intake/rdc-ui-refresh/state/rulings.md`. Where a ruling and an owner decision differ, the ruling wins.

**R1. Red accent** (ASKED:2026-12-06T09:10Z). Watcher · Red and Warmth: move the danger hue. Each style keeps its red or coral accent; destructive and `run.failed` take a clearly different hue, and the ✕ shape stays. (Settles the brief's open (a)/(b) choice as (a); themes TH7.)

**R2. Reversals, with safeguards** (ASKED:2026-12-06T09:10Z). The side panel is removed only after the approvals chip lands. The chip shows scope and version; fingerprint, error with Retry and the auto-lock note move into its popover; unlock keeps UnlockPanel. (Chat CS8 after CS6; app chrome AC3.)

**R3. Order on shared files, first ask** (ASKED:2026-12-06T09:10Z). The operator asked to investigate first (`the last plans decided to remove the right panel`); to be asked again.

**R4. Result after reload, first ask** (ASKED:2026-12-06T09:10Z). The operator asked to investigate where results are stored (D1 has a 10 GB per-database limit; R2 preferred, encrypted, decrypted in the browser); to be asked again.

**R5. Run results: R2, and move the tail too** (ASKED:2026-12-06T09:16Z). Each run's full structured result (cap 256 KiB, cut with a partial mark) is sealed under a CEK-derived subkey in CONFIG_BUCKET with a pointer row in D1 and opened in the browser; the existing 8 KiB tail moves out of the `console_runs` D1 row into the same object, so D1 keeps only small fixed-size fields; the 30-day purge deletes objects before rows; a per-org byte budget caps it. (Run result store RS1 to RS5.)

**R6. Theme preference** (ASKED:2026-12-06T09:16Z). This device only (the existing localStorage key `theme`, extended to the nine styles); no server change. (Overrides T10 and the brief's key `rdc:theme`; app chrome AC5.)

**R7. Order on shared files, second ask** (ASKED:2026-12-06T09:16Z). The operator clarified that "the new plans" (the brief's draft plans) remove the right panel; to be asked again with that read.

**R8. Panel parts, nothing may be lost** (ASKED:2026-12-06T09:27Z). An approvals chip by the input opens a menu with waiting passkey taps (one-tap approve), approved commands, standing allow rules with Revoke, and Stop all; waiting taps also stay as cards in the chat. The conversation title menu gets "Runs in this chat" (counts by family, every run, click to jump). Each run card's Breakdown keeps the timings. The panel is deleted only after both land, with a test per feature. (Chat CS6, CS9, CS2, CS8.)

**R9. Order, third ask** (ASKED:2026-12-06T09:27Z). The operator asked whether the plans can be independent (`I'm fine with different plan naming`); regrouping by single file owner was proposed; the operator asked for a deeper analysis, then to be asked again.

**R10. Regroup into four surface plans** (ASKED:2026-12-06T09:44Z). Approve four surface plans in a ui-refresh program: chat surface (chat and run-card files), app chrome (sidebar, user menu, theme menu, install item, config chip), UI themes (tokens, styles, contrast gate, step list and timing colours), run result store (results and the tail move to R2). Single-file ownership; run animations and settings-ui keep the rest with dated correction lines; three first-wave shell boxes (run-scene host, stored-run reader, style list) are the only cross-plan links; translations split by namespace; registry files regenerate at landing.

**R11. Result tables** (ASKED:2026-12-06T09:44Z). All rows in a fixed-height scroll area with a declared bound tied to the 256 KiB result cap; no paging. (Chat CS4.)

## Lead decisions (settled from the code)

Settled by the lead on 2026-12-06 from the code and the repo rules, not put to the operator. They bind the four plans like a ruling.

**L1. Result columns are contract data.** No third web mapping file: `private/account/CLAUDE.md:299-301` allows exactly two (contract-form.ts, contract-context.ts). Merged column sets live in a new `packages/shared/src/cli-contract/data/result-columns.json`, keyed by command path, with a typed reader `packages/shared/src/cli-contract/result-columns.ts` and its test; `components/console/ResultView.tsx` reads the reader generically, so no web file names a command. Chat surface owns those files (CS4).

**L2. RunBlock.tsx has one owner: run animations.** PLAN-ui-themes.md TH3 does not touch `components/console/runs/RunBlock.tsx`; RA-SPEC also replaces its palette classes (`:37-39`, `:187`) with state tokens. RunStatusBar.tsx stays TH3's alone. SU-ME loses RunBlock.tsx to run animations.

**L3. RunDetail.tsx has one owner: run result store.** RS4 owns `pages/console/RunDetail.tsx` outright; SU-ME loses it.

**L4. The provider deprecated flag exists** (`packages/shared/src/ai/models.ts:23-24`, `deprecated?: boolean`); CS7 folds older models by it.

## Stack mapping

How the brief's tooling lands on this repo. The left column is what the brief asks for; the right is what the plans build.

| Brief asks for | Built as |
|---|---|
| `ci/check-theme-contrast.mjs` (Node, no dependencies, `--selftest`) | `scripts/gates/check-theme-contrast.ts` with the repo gate header, `--selftest`, a shrink-only baseline through `scripts/lib/shrink-only-baseline.ts`, a pytest under `.ci/rediacc_ci/tests/gates/`, three-point wiring (`package.json`, `scripts/ci-runner/manifest.ts`, the `ci-quality.yml` step in lane `quality-account`), `gates.lock.json` via `npm run gen:gates-lock`, a gate contract and an anti-vacuity entry (themes TH6) |
| `reference/code/theme/gen-theme-css.mjs` | `scripts/gen/gen-theme-css.ts` with `--check`, registered in `.ci/config/generated-artifacts.json` with `when: pre-push` (themes TH1) |
| `specs/themes/*.json` at the repo root | `private/account/web/src/styles/themes/*.json`, so hex lives only under `styles/**` (themes TH1) |
| New `useThemePreference`, key `rdc:theme`, per-account | the existing `hooks/use-theme.ts`, key `theme`, device only (R6; app chrome AC5) |
| i18n namespaces `common`, `console`, `ai` | `shell` (new, app chrome), `aiChat` and `aiTimeline` (chat surface), `console` stays run animations', every other namespace SU6's |
| A new `components/ai/chat/ResultView.tsx` | the existing `components/console/ResultView.tsx`, reading column sets from contract data in packages/shared (L1; chat CS4) |
| Result tables "all rows" | a fixed-height scroll area with a bound tied to the 256 KiB cap (R11) |
| "Keep the structured result with the run" under D1 | an R2 object under a CEK subkey with a D1 pointer (R5) |

- **npm, not pnpm**; `npm run install:natives` after an install; the pinned npm only.
- **Biome and `check:ci-*` gates in `.ts`**, never a new linter; every new gate lands with a planted-defect control observed red, then green.
- **One branch, one PR.** All four plans ride the live `MMDD-N` branch. Writers work in leases (`./run.sh worktree lease`), commit through `./run.sh worktree commit` with `PR-TASK:` and `Plan-Box:` trailers, and the lead lands with `./run.sh worktree land <id> --all --me <me>`. Submodule first: account changes commit in `private/account`, then the console gitlink.
- **English first, one i18n owner per namespace.** Writers propose English splices in their reports; the namespace's owner box applies them, then the 12 locales are naturalized per `docs/i18n/CONVENTIONS.md` (Sonnet), and `npm run i18n:generate-hashes` runs once per surface. The hash file merges at landing.
- **Prose rules** (`docs/agent-reference/prose-style.md`): no em dashes in authored text or UI copy, no first or second person, sentence case and American spelling in English UI strings. The copy in `package/` is exempt as the other author's text.
- **No suppressions.** A baseline entry carries a `BLOCKER:` reason naming the box that drains it (`docs/agent-reference/suppressions.md`); a gate is never silenced to get past it.
- **Registry and generated files** (`package.json`, `scripts/ci-runner/manifest.ts`, `gates.lock.json`, `ci-quality.yml`, biome overrides, `.ci/config/generated-artifacts.json`, `i18n/locales/.translation-hashes.json`, the drizzle journal and migration numbers) are edited by the box that needs them and regenerate, merge or renumber at landing (R10).
- **The preview scripts are never ported or run** in a proof (`package/reference/preview/README.md`); `reference/code/` is a set of sketches, adapted to the real components named in `01-verified-context.md`.
- **No film or show names** anywhere (T7), in UI, code, comments, docs and commit messages.
- **Screenshots** come from seeded bench or dev data only; the console repository is public.
