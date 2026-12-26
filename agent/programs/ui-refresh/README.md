# ui-refresh

The rdc ui refresh: nine named styles on the portal's existing tokens behind one Theme list, run objects that keep their meaning through colour + shape + label, a contrast gate; an AI chat whose run card is simple by default with every detail one click away (Result · Steps · Output, Breakdown, Copy), result tables on the shared DataTable, interpret-only prose, one chat-settings button, approvals in the chat with a chip; a tidier portal frame (288px sidebar, single chevrons, Install app in the user menu, one org-config chip); and run results that survive a reload, sealed in R2.

Planned 2026-12-06 on branch `1121-1` in `/home/developer/console`. Source brief: `package/` (a byte-for-byte copy of `/home/developer/Downloads/rdc-ui-refresh.zip`, with `package/PROMPT.md` naming the zip and the operator's intake request). Operator rulings that override it: `02-decisions.md`. Plans and boxes: `agent/plans/PLAN-ui-themes.md`, `PLAN-app-chrome.md`, `PLAN-chat-surface.md`, `PLAN-run-result-store.md`. Program state: `state/`.

## Read order

1. `02-decisions.md`: eleven operator rulings with their ASKED minutes, the owner decisions T1 to T11, C1 to C14, A1 to A4, P1 and P2, and the stack mapping; they override `package/`
2. `01-verified-context.md`: the brief's claims checked against the tree (X1 to X21) with `file:line`, the facts added while planning, and the overlap with live plans
3. `03-execution-guide.md`: plans and Owns, the three shell boxes that are the only cross-plan edges, waves, controls, accept commands, the correction lines, the definition of done
4. `CHECKLIST.md`: one box per deliverable
5. the four plans, for box ids, exact Owns, accept commands and the `Brief:` line naming the package content each box implements
6. `package/`: the brief itself, in this order: `README.md`, `docs/01-principles.md`, `docs/02-decisions.md`, the surface doc a box names (`docs/03-themes.md`, `docs/04-chat-run-card.md`, `docs/05-app-chrome.md`), `docs/06-findings.md`, `docs/07-agent-workflow.md`, then the `reference/code/` sketch and the `reference/screenshots/` pictures the box cites

## Working ethos

- **The code wins.** The brief was written from the rendered DOM on the eu bench; where it and the tree disagree, `01-verified-context.md` and the plan box say which way, and the box follows the code.
- **Every box cites its package content.** The operator asked that each task name the zip content it uses, specifically. A box's `Brief:` line names the package path and section; a writer reads those files before the code.
- **Sketches are sketches.** `package/reference/code/` shows intent in the repo's conventions; names, imports and APIs are adapted to the real components. `package/reference/preview/` scripts patch a running app and are never ported or run.
- **Tests and controls first.** A control fails on the current tree before the change and passes after; the report quotes both runs.
- **Nothing the panel did is lost** (R8): its approvals, runs list and timings move first, each with a test, and only then is it deleted.
- **No em dashes, no first or second person** in authored prose and UI copy; no film or show names anywhere.
- **Repair forward.** Never `git checkout`, `restore`, `stash` or `clean`; the tree holds other sessions' work.

## Staffing

Four plans, one per surface, single-file ownership (R10). One lease writer per box; boxes of one plan that share a file run in order.

| Plan | Owner of | Writers |
|---|---|---|
| UI themes (TH) | tokens, styles, the contrast gate, step-list and timing colours | Opus for TH6 (a new gate is its own oracle), Sonnet for TH1, TH2, TH3, TH7 |
| App chrome (AC) | sidebar, user menu, Theme submenu, Install app, config chip, the style list shell, the `shell` namespace | Sonnet for AC1, AC2, AC4, AC6 and the locales; Opus for AC3 and AC5 (focus, early apply) |
| Chat surface (CS) | the chat and run-card files, the AI timeline, tabs, ResultView, the prompt files, the `aiChat` and `aiTimeline` namespaces | Opus for CS1, CS2, CS6; Sonnet for CS0, CS3, CS4, CS5, CS7, CS9, CS8 and the locales |
| Run result store (RS) | the sealed run-result object, its routes, migration, purge, executor upload and browser read | Opus for RS1, RS2, RS4; Sonnet for RS0, RS3, RS5 |

PLAN-run-animations.md and the settings-ui plans keep their files (correction lines of 2026-12-06 in their plans). Read-only lookups go to Haiku; judgement across files to Sonnet; adversarial or design questions to Opus (docs/agent-reference/model-routing.md).

## Out of scope

Settings → Appearance with larger previews (package/docs/03-themes.md, "Later"); a per-account theme store (R6); an AI auto-title for conversations (finding F9 holds, but no titling exists to fix; a new design, carried as a finding); a second branch or stacked PRs.
