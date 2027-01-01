# 03. Execution guide

Status: planning, 2026-12-06. Four plans, one per surface, each owning its files alone (ruling R10, ASKED:2026-12-06T09:44Z). Paths are under `private/account/web/src/` unless stated.

## Before anything

1. Read `02-decisions.md`: eleven operator rulings, the owner decisions and the stack mapping override `package/`.
2. The lead registers the four plans in `agent/plans/QUEUE.md ## Promoted` and `.ci/config/plan-boxes.json`, with an epic per plan (`worklist.py --epic <me> new --plan <plan> <title>`), applies the header `Owns:` changes the existing plans need (listed in the intake report), and lands the correction lines below in the same commit.
3. Re-judge PLAN-run-animations.md RA12 (its StepList code landed in account 428132c5): tick it with that evidence or name what is left. TH3 and CS2 wait on it.
4. Re-read `01-verified-context.md` before each wave; every `file:line` there is a hypothesis until re-read.

## Plans and their Owns

| Plan | Box ids | Owns (summary; the plan header is exact) |
|---|---|---|
| `agent/plans/PLAN-ui-themes.md` | TH1, TH2, TH3, TH6, TH7, THL1 | `styles/**` (app.css, the nine specs under `styles/themes/`, the generated CSS, effects, run markers, their tests), `scripts/gen/gen-theme-css.ts`, `scripts/gates/check-theme-contrast.ts` with its baseline and pytest, `components/console/{StepList,StepBreakdown,StepTimingPanel}.tsx` and their tests, `components/console/animations/theme.ts` and its test, the palette classes of `runs/RunStatusBar.tsx` |
| `agent/plans/PLAN-app-chrome.md` | AC1 to AC8, ACL1 | `components/ui/sidebar.tsx`, `components/sidebar/{NavUser,WorkspaceSwitcher,ThemeSubmenu,InstallAppItem}.tsx` and tests, `sw/{InstallPrompt.tsx,install-prompt.ts}`, `App.tsx`, `hooks/use-theme.ts`, `main.tsx`, `lib/theme/styles.ts`, `components/console/SessionChip.tsx`, `components/config/ConfigLockControl.tsx`, the two chip mounts in `components/Layout.tsx`, the `shell` namespace with `i18n/config.ts`, the 21 e2e files that click the lock buttons |
| `agent/plans/PLAN-chat-surface.md` | CS0 to CS11, CSL0, CSL1 | `components/ai/timeline/**`, `components/ai/chat/**`, `pages/console/AiChat.tsx`, `components/ui/tabs.tsx`, `components/console/ResultView.tsx`, `packages/shared/src/cli-contract/{data/result-columns.json,result-columns.ts}` with its test, the `aiChat` and `aiTimeline` namespaces, `packages/cli/src/services/ai/{loop,ui-tools,fact-guard}.ts` with their tests and the F1 fixture, e2e 27-10 |
| `agent/plans/PLAN-run-result-store.md` | RS0 to RS5, RSL1 | `packages/shared/src/config-crypto/{run-result,run-tail,scoped-keys,index}.ts`, `private/account/src/{services/console-run.service.ts,routes/console-runs.ts,dto/console-run.dto.ts,db/schema.ts,entry/cloudflare.ts}` (the run blocks only), the migration, the console-run integration tests, `packages/cli/src/services/serve/run-index.ts` and its tests, `api/console.ts`, `lib/run-store/**`, `lib/config-session/{key-ops,hub-core}.ts`, `providers/ConfigSessionProvider.tsx`, `pages/console/RunDetail.tsx`, `components/console/runs/RunDock.tsx` |
| PLAN-run-animations.md (kept) | RA-SPEC ships RunScene | `components/console/animations/**` except theme.ts, `families/**`, `runs/RunBlock.tsx` alone (wiring and palette classes), `lib/contract-context.ts`, `hooks/useAnimationSpec.ts`, `locales/*/console.json` |
| settings-ui (kept) | SU-ME, SU6, SU8a, SU8c | `data-table/**`, `ui/status-badge.tsx`, `ConfigLockedNotice.tsx`, every other page except `pages/console/RunDetail.tsx` (run result store), and `locales/**` except `aiChat`, `aiTimeline`, `console` and `shell` |

## The only cross-plan edges

Three first-wave shell boxes (R10), each small, each landing before the boxes that read it:

| Shell | Box | Read by |
|---|---|---|
| RunScene host (resolves the spec from the command, draws RunAnimation) | PLAN-run-animations.md RA-SPEC (signature 47dc0b03; corrected 2026-12-06 to ship `animations/RunScene.tsx`) | chat CS2 mounts it in the running Result tab |
| `useStoredRun` stored-run reader | PLAN-run-result-store.md RS0 | chat CS2 reads output and the partial flag through it |
| The style list `lib/theme/styles.ts` | PLAN-app-chrome.md AC4 | themes TH6 asserts the specs equal it |

Ordering edges that are not code edges: TH3 waits for RA12's re-judged tick (StepList.tsx); RunBlock.tsx is run animations' alone, and RA-SPEC replaces its palette classes; RS3 waits for RA8 (both edit `run-index.ts`); CS4 waits for SU3 (the DataTable column contract); SU-ME's ConfigLockedNotice deletion waits for CS0 and CS8 (ConversationView); THL1 and ACL1 wait for each other's visible pieces (AC5, TH1); RSL1 and CSL1 wait for each other's card and store (CS2, RS4). Box ids with a hyphen do not resolve as edges, so RA-SPEC is named by its signature.

## Waves

| Wave | Boxes (start together) | Gate between waves |
|---|---|---|
| w1 | TH1, TH2, AC1, AC3, AC4, CS0, CSL0, RS0, RS1, and RA-SPEC once RA12 is ticked | each box's accept rc 0 on the landed tree |
| w2 | TH6, AC2, AC6, CS1, CS6, CS7, CS9, RS2 | the shells of w1 landed |
| w3 | TH7, AC5, CS2, RS3 (after RA8), RS4, RS5 | RA-SPEC and RS0 landed for CS2 |
| w4 | TH3, CS3, CS4, CS5, AC7 | CS2 landed |
| w5 | CS8 (after CS6, CS9 and CS2, a test per panel feature confirmed by the lead), AC8 | |
| w6 | CS10, then CS11 | every chat code box landed |
| live | THL1, ACL1, RSL1, CSL1 on the eu bench | `deploy_bench` of the branch |

One lease per box; boxes that share a file inside one plan (AC1, AC2 and AC5 on NavUser.tsx; CS2, CS3 and CS5 on the timeline) run one after another, landed in order. Writers on code are Sonnet where an oracle exists (CS0, AC1, AC2, AC6, CS3, CS5, the locale boxes) and Opus where the artifact is the oracle (TH6, RS1, RS2, CS1, CS6). The four i18n owner boxes (AC7, AC8, CS10, CS11) are single-owner per namespace; writers put English splices in their reports.

## Red-first controls and accept commands

Every box in the four plans names a control that fails on the current tree and an accept command with its expected exit code. The control is planted on the real tree, observed red, removed or fixed, observed green, and the writer's report quotes both runs. Accept commands run named tests (`cd private/account/web && npx vitest run <path>`, `cd private/account && npx vitest run <path>`, `cd packages/cli && npx vitest run <path>`, `cd packages/shared && npx vitest run <path>`) or a gate's `--selftest` and check; a lease runs named tests and `npm run ci -- --narrow`, never the full gate. Live boxes accept as `live-proof bench account-smoke` with screenshots under `state/screenshots/<surface>/`.

## Correction lines in the existing plans

Each lands under the box it corrects as `(corrected 2026-12-06, ASKED:<minute>Z) <text>`; the box lines stay byte-identical (check:ci-plan-boxes).

| Plan, box | Correction |
|---|---|
| PLAN-run-animations.md RA12 | re-investigate and tick (code landed 428132c5); StepList colours belong to UI themes; SessionRunsPanel.tsx is deleted by chat surface |
| PLAN-run-animations.md RA-SPEC | no longer edits CommandRow.tsx; ships `animations/RunScene.tsx` and wires RunBlock; chat surface mounts RunScene; also replaces RunBlock.tsx's palette classes with state tokens |
| PLAN-settings-ui-migration.md SU-ME | the chat, sidebar, install, step-list, step-timing and config-chip files leave SU-ME to their named owners, which migrate their primitives; the ConfigLockedNotice deletion waits for chat surface's ConversationView boxes |
| PLAN-settings-ui-migration.md SU6 | owns `locales/**` except `aiChat`, `aiTimeline` (chat surface), `console` (run animations) and `shell` (app chrome) |
| PLAN-ui-findings-docs-proof.md T2 | the `aiChat` and `console` namespaces are translated by their owning plans |
| PLAN-settings-ui-gates.md SU8a | hex allowed in `styles/**`, not only app.css; palette classes in run components are findings |
| PLAN-settings-ui-gates.md SU8c | sentence case and American spelling (F13 plus the spelling contradiction) |
| PLAN-console-run-timings.md LP-bench | the panel bar goes; timings are proved through Breakdown |
| PLAN-ai-composer.md LP-bench | the model control is the chat-settings button |
| PLAN-console-run-index.md RI-L1 | the tail is read from the R2 run-result object |

The run-animations package principle 7 (`agent/programs/run-animations/package/docs/01-principles.md`, "objects keep fixed colors") becomes "objects keep fixed meaning: color + shape + label". That file is a byte-for-byte copy of another brief and is not edited; the replacement is recorded here and in PLAN-run-animations.md through the RA12 correction's cross-reference to TH2.

## Definition of done (per change)

From `package/docs/07-agent-workflow.md` section 4, adapted to the stack:

- Implemented in the source, not hidden or patched. Removed UI is deleted (no dual path).
- Tokens only: no hex outside `styles/**`, no arbitrary Tailwind values, no `innerHTML`.
- `check:ci-theme-contrast` passes and its baseline only shrinks, to empty by TH7.
- Keyboard and screen reader: tabs, menus and submenus are operable; names come from visible labels; `aria-expanded` and `aria-selected` are correct.
- Every new English string has an i18n key in all 13 locales, owned by its namespace's box.
- Bench live proof: before and after screenshots of the same conversation, in Light and in one dark style (THL1, ACL1, CSL1, RSL1).
- Each box's accept command at its stated exit code on the landed tree, the gates run and skipped named in the landing report.
