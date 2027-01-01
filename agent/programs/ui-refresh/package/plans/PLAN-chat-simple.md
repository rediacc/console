# PLAN: Chat simple -- simple by default with every detail one click away: the run card with Result · Steps · Output tabs, Breakdown and Copy, failed/running states, merged result tables, interpret-only prose, the single chat-settings button, approvals in the chat with an auto-approve chip, the removal of "Used in this session", and app-chrome tidy-ups

Status: draft -- owner decisions C1 to C14 and A1 to A4 given on 2026-12-06 (rdc-ui-refresh/docs/02-decisions.md); needs the repo's ASKED approval
Owner: TBD
First-Seen: 2026-12-06
Updated: 2026-12-06
Priority: P2 -- the chat shows internal self-corrections, loses results on reload, and repeats every fact up to three times
Depends-On: PLAN-run-animations.md#RA12, PLAN-run-animations.md#RA-SPEC, PLAN-settings-ui-components.md#SU3, PLAN-settings-ui-components.md#SU5, PLAN-ui-themes.md#TH3
Concurrency: CS0 and CS1 first and independent (backend/prompt); CS7 to CS10 (chrome) at once, any time; CS2 to CS4 after RA12 and RA-SPEC land on the same files and before SU-ME takes them (see EDITS-existing-plans.md); CS5 and CS6 after CS2; CS11 last
Owns: agent/plans/PLAN-chat-simple.md, private/account/web/src/components/ai/timeline/Cards.tsx, private/account/web/src/components/ai/timeline/CommandRow.tsx, private/account/web/src/components/ai/chat/UserRunCard.tsx, private/account/web/src/components/ai/chat/ResultView.tsx (new), private/account/web/src/components/ai/chat/result-columns/*.ts (new), private/account/web/src/components/ai/chat/Composer.tsx, private/account/web/src/components/ai/chat/ModelPicker.tsx, private/account/web/src/components/ai/chat/ChatSettingsMenu.tsx (new), private/account/web/src/components/ai/chat/ApprovalChip.tsx (new), private/account/web/src/components/ai/chat/ChatShell.tsx, private/account/web/src/components/ai/chat/SessionRunsPanel.tsx (deleted), private/account/web/src/components/sidebar/AppSidebar or ui/sidebar (width), private/account/web/src/components/sidebar/WorkspaceSwitcher.tsx, private/account/web/src/components/sidebar/NavUser.tsx (Install app item; coordinated with PLAN-ui-themes TH4), private/account/web/src/sw/InstallPrompt.tsx, the header config label/lock button (file to find), private/account/src/services/console-run.service.ts (CS0), the assistant system prompt (CS1), private/account/web/src/i18n/locales/** (keys)
Live-Proof: bench -- the hostinger repos conversation before/after, a failed run, a running run, a reload

## Rulings
- C1 to C14, A1 to A4 (owner, 2026-12-06), see rdc-ui-refresh/docs/02-decisions.md.
- No global Simple/Advanced toggle; removed UI is deleted (no dual paths); tokens only; no `.tsx` names a command (column sets are data).

## Context
Bench preview: rdc-ui-refresh/reference/preview/rdc-chat-simple.js and screenshots/chat. Findings F1, F2, F5, F6, F8, F10, F12 in docs/06-findings.md.

## Boxes

- [ ] CS0 [writer] Result survives reload (finding F2, blocking). Keep a typed, bounded structured result (or a re-fetch handle) with the run so the Result tab renders after reload; mark output text `complete: false` when only the 8 KB tail exists. Respect the D1 budget (size report). Control: reload a finished run → Result tab renders the same rows as live. Accept: `npm test -w private/account -- console-run` rc 0 + size report.
- [ ] CS1 [writer] No self-corrections (F1). The model receives the tool result before any rendered answer, or is told the table was system-rendered; a final message beginning with a correction about earlier turns is regenerated. Control: replaying the hostinger conversation yields no "I filled in that table…" text. Accept: the chat transcript test (to write) rc 0.
- [ ] CS2 [writer] Run card. Header question + "Ask" removed; always-on timing bar + legend removed (also on collapsed cards); tabs Result (default) · Steps · <time> · Output; Breakdown opens StepTimingPanel; Copy on Output ("Copy (partial)" when incomplete); default tab Steps for failed/retrying/cancelled; Result shows RunAnimation while running. Tests first: tab keyboard (arrows, Home, End); failed run opens Steps at the failing step; Copy label reflects completeness. Control: `grep -rn '"Ask"' src/components/ai` prints nothing for the card header. Accept: `cd private/account/web && npx vitest run src/components/ai` rc 0.
  Depends on: RA12, RA-SPEC, TH3.
- [ ] CS3 [writer] Folding older runs (C2): a succeeded run folds to one line when a newer run starts; never on a timer, never failed/cancelled/destructive. Accept: vitest rc 0.
  Depends on: CS2.
- [ ] CS4 [writer] Result tables (C8): ResultView picks a renderer by result shape; per-type merged column sets as data (first: machine status --repositories → Repo · State · Used, all rows, ≥ 70 % warning); DataTable (SU3); one byte formatter (F6). Control: a raw `<table>` in ResultView fails SU8b. Accept: vitest rc 0 + `npx biome lint private/account/web/src` rc 0.
  Depends on: CS0, CS2, SU3.
- [ ] CS5 [writer] Prose (C9): the assistant interprets table results (counts, exceptions, next step) instead of restating. Accept: prompt eval on the hostinger fixture shows no row-by-row restatement.
- [ ] CS6 [writer] Approvals (C13, F8): ask only when a command needs approval, in the chat (Allow once / Always here / Deny); delete the "Remember approvals…" row; ApprovalChip with revocable list. Tests first: read-only command shows no approval UI; "Always here" shows the chip; ✕ revokes. Accept: vitest rc 0.
- [ ] CS7 [writer] Chat settings button (C14): one square button with Profile › / Model › submenus (older models folded; "\u0000" prefix normalised, F10); the two selects deleted. Accept: vitest rc 0.
- [ ] CS8 [writer] Side panel removed (C12): SessionRunsPanel and its header toggle deleted. Control: `grep -rn SessionRunsPanel src` prints nothing. Accept: vitest + build rc 0.
  Depends on: CS2 (Breakdown in place first).
- [ ] CS9 [writer] Sidebar 288px default, single ChevronDown on workspace and user menu triggers (A1, A2). Accept: vitest rc 0.
- [ ] CS10 [writer] Install app in the user menu (A3) via `beforeinstallprompt`; floating box deleted; `● vNNNN` config chip with popover (A4) replacing the label + lock button. Tests first: item hidden when no prompt; chip shows filled/hollow dot by lock state; "Lock now" locks. Accept: vitest rc 0.
- [ ] CS11 [writer] i18n keys (rdc-ui-refresh/reference/code/i18n/en-keys.json) in 13 locales. Accept: `npm run check:ci-i18n-completeness && npm run check:ci-i18n-placeholders` rc 0.

### Live proof
- [ ] CS-L1 [live] eu bench: the hostinger repos conversation (before/after), a reload (Result still renders), a failed run (opens on Steps), a running run (animation in Result), Breakdown dialog, settings submenus, approval flow on a mutating command. Accept: live-proof bench account-smoke.

## Risks
1. File overlap with RA12/RA-SPEC and SU-ME: see EDITS-existing-plans.md for the ordering.
2. D1 budget for CS0: bounded summary + size report; fall back to re-fetch on demand.
3. Users relying on the side panel: Breakdown covers its unique feature; a run index can go into the title menu later.
