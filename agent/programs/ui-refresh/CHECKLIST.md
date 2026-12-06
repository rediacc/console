# Handoff checklist: ui-refresh

Status: planning
Owner: d778be9d
Plans: agent/plans/PLAN-ui-themes.md (TH1 to TH7, THL1), PLAN-app-chrome.md (AC1 to AC8, ACL1), PLAN-chat-surface.md (CS0 to CS11, CSL0, CSL1), PLAN-run-result-store.md (RS0 to RS5, RSL1); box ids in brackets

Tick a line only after its plan box or worklist item is ticked with probed evidence.

## Program files
- [ ] README.md, 01-verified-context.md, 02-decisions.md, 03-execution-guide.md, state/README.md, package/ (byte-for-byte, with PROMPT.md)
- [ ] the four plans registered in QUEUE.md ## Promoted and plan-boxes.json, an epic each
- [ ] the header Owns changes of the existing plans applied, and the ten correction lines landed
- [ ] RA12 re-judged and ticked (or its remainder named)

## Shell boxes (first wave)
- [ ] RunScene host shipped by RA-SPEC [PLAN-run-animations.md RA-SPEC]
- [ ] `useStoredRun` stored-run reader [RS0]
- [ ] style list `lib/theme/styles.ts` [AC4]

## Themes
- [ ] nine specs under styles/themes/, the generator with `--check`, themes.generated.css, theme-effects.css [TH1]
- [ ] `--run-failed`, `--run-cancelled`, run-markers.css, animations/theme.ts remapped [TH2]
- [ ] StepList, StepBreakdown, StepTimingPanel, RunStatusBar on state and chart tokens [TH3]; RunBlock by RA-SPEC
- [ ] check:ci-theme-contrast with R7, R8, R9, selftest, baseline, pytest, wiring [TH6]
- [ ] danger hue moved in Watcher · Red and Warmth, Skytower's warning pair fixed, baseline empty [TH7]
- [ ] bench screenshots of all 12 Theme entries [THL1]

## App chrome
- [ ] sidebar 288px default and reset, single ChevronDown [AC1]
- [ ] Install app item above Sign out, floating box deleted [AC2]
- [ ] one config chip with its popover, ConfigLockControl deleted [AC3]
- [ ] device-only Theme preference, Theme submenu, early apply, toggle group deleted [AC5]
- [ ] the 21 e2e files open the chip first [AC6]
- [ ] `shell` namespace in English [AC7] and 12 locales [AC8]
- [ ] bench screenshots of the frame [ACL1]

## Chat surface
- [ ] ConversationView split [CS0]
- [ ] bench capture of the F1 conversation as a fixture [CSL0]
- [ ] present gated on the stored result, interpret-only prose, 70% threshold [CS1]
- [ ] run card tabs, Breakdown, Copy and Copy (partial), failure on Steps, RunScene while running [CS2]
- [ ] older succeeded runs fold [CS3]
- [ ] result tables on DataTable, merged columns as contract data in packages/shared (result-columns.json and its reader), bounded scroll area [CS4]
- [ ] chat palette classes on tokens [CS5]
- [ ] approvals chip with taps, approved commands, rules, Revoke, Stop all; remember row deleted [CS6]
- [ ] one chat-settings button [CS7]
- [ ] "Runs in this chat" in the title menu [CS9]
- [ ] side panel deleted after a test per feature [CS8]
- [ ] `aiChat` and `aiTimeline` in English [CS10] and 12 locales [CS11]
- [ ] bench before and after [CSL1]

## Run result store
- [ ] sealed run-result object with a teammate scope key [RS1]
- [ ] upload route, pointer columns, tail column dropped, per-org budget, size report [RS2]
- [ ] executor uploads the object [RS3]
- [ ] GET route, openRunResult, useStoredRun on the object, run-tail deleted [RS4]
- [ ] purge objects before rows, orphan sweep [RS5]
- [ ] bench reload proof, teammate read [RSL1]

## Close
- [ ] every box ticked with its landed sha; findings F1 to F14 each closed by a box or recorded with evidence (F9 as a finding item)
- [ ] the PR body lists deleted files (InstallPrompt.tsx, ConfigLockControl.tsx, SessionRunsPanel.tsx, run-tail.ts) and the before and after screenshots
