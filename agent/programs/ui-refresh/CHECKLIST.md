# Handoff checklist: ui-refresh

Status: executing
Owner: d778be9d
Plans: agent/plans/PLAN-ui-themes.md (TH1 to TH7, THL1), PLAN-app-chrome.md (AC1 to AC8, ACL1), PLAN-chat-surface.md (CS0 to CS11, CSL0, CSL1), PLAN-run-result-store.md (RS0 to RS5, RSL1); box ids in brackets

Tick a line only after its plan box or worklist item is ticked with probed evidence.

## Waves

**Program files**
- [ ] w1 README.md, 01-verified-context.md, 02-decisions.md, 03-execution-guide.md, state/README.md, package/ (byte-for-byte, with PROMPT.md)
- [ ] w2 the four plans registered in QUEUE.md ## Promoted and plan-boxes.json, an epic each
- [ ] w3 the header Owns changes of the existing plans applied, and the ten correction lines landed
- [ ] w4 RA12 re-judged and ticked (or its remainder named)


**Shell boxes (first wave)**
- [ ] w5 RunScene host shipped by RA-SPEC [PLAN-run-animations.md RA-SPEC]
- [ ] w6 `useStoredRun` stored-run reader [RS0]
- [ ] w7 style list `lib/theme/styles.ts` [AC4]


**Themes**
- [ ] w8 nine specs under styles/themes/, the generator with `--check`, themes.generated.css, theme-effects.css [TH1]
- [ ] w9 `--run-failed`, `--run-cancelled`, run-markers.css, animations/theme.ts remapped [TH2]
- [ ] w10 StepList, StepBreakdown, StepTimingPanel, RunStatusBar on state and chart tokens [TH3]; RunBlock by RA-SPEC
- [ ] w11 check:ci-theme-contrast with R7, R8, R9, selftest, baseline, pytest, wiring [TH6]
- [ ] w12 danger hue moved in Watcher · Red and Warmth, Skytower's warning pair fixed, baseline empty [TH7]
- [ ] w13 bench screenshots of all 12 Theme entries [THL1]


**App chrome**
- [ ] w14 sidebar 288px default and reset, single ChevronDown [AC1]
- [ ] w15 Install app item above Sign out, floating box deleted [AC2]
- [ ] w16 one config chip with its popover, ConfigLockControl deleted [AC3]
- [ ] w17 device-only Theme preference, Theme submenu, early apply, toggle group deleted [AC5]
- [ ] w18 the 21 e2e files open the chip first [AC6]
- [ ] w19 `shell` namespace in English [AC7] and 12 locales [AC8]
- [ ] w20 bench screenshots of the frame [ACL1]


**Chat surface**
- [ ] w21 ConversationView split [CS0]
- [ ] w22 bench capture of the F1 conversation as a fixture [CSL0]
- [ ] w23 present gated on the stored result, interpret-only prose, 70% threshold [CS1]
- [ ] w24 run card tabs, Breakdown, Copy and Copy (partial), failure on Steps, RunScene while running [CS2]
- [ ] w25 older succeeded runs fold [CS3]
- [ ] w26 result tables on DataTable, merged columns as contract data in packages/shared (result-columns.json and its reader), bounded scroll area [CS4]
- [ ] w27 chat palette classes on tokens [CS5]
- [ ] w28 approvals chip with taps, approved commands, rules, Revoke, Stop all; remember row deleted [CS6]
- [ ] w29 one chat-settings button [CS7]
- [ ] w30 "Runs in this chat" in the title menu [CS9]
- [ ] w31 side panel deleted after a test per feature [CS8]
- [ ] w32 `aiChat` and `aiTimeline` in English [CS10] and 12 locales [CS11]
- [ ] w33 bench before and after [CSL1]


**Run result store**
- [ ] w34 sealed run-result object with a teammate scope key [RS1]
- [ ] w35 upload route, pointer columns, tail column dropped, per-org budget, size report [RS2]
- [ ] w36 executor uploads the object [RS3]
- [ ] w37 GET route, openRunResult, useStoredRun on the object, run-tail deleted [RS4]
- [ ] w38 purge objects before rows, orphan sweep [RS5]
- [ ] w39 bench reload proof, teammate read [RSL1]


**Close**
- [ ] w40 every box ticked with its landed sha; findings F1 to F14 each closed by a box or recorded with evidence (F9 as a finding item)
- [ ] w41 the PR body lists deleted files (InstallPrompt.tsx, ConfigLockControl.tsx, SessionRunsPanel.tsx, run-tail.ts) and the before and after screenshots
