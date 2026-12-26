The analyst read the code for each Part D item and did not run the app, so anything that needs a live run is marked CANNOT VERIFY. All paths below are under `private/account/web/src/` unless noted. No existing plan box covers any of these items. The only open boxes in the console and chat plans are the `LP-bench` and `CL-L1` live-proof steps and `IA9`, none of which touch these defects. The dock-prompt plan boxes DP1–DP11 are all ticked, which is why some popup behaviour already exists.

## Items

**Runs / Console / command execution**

| Item | Status | Evidence | Cause |
|---|---|---|---|
| Console page has no command input, and the input lives in a "Runs" drawer | CONFIRMED | `pages/console/Console.tsx:202` shows the "Run any of N commands" subtitle and has no input. The only box is `PanelPrompt` inside `components/console/runs/RunPanel.tsx`, titled `runPanelTitle` = "Runs" (`i18n/locales/en/console.json:384`). | G5 |
| Jobs vs Runs naming | CONFIRMED | `lib/nav-config.ts:383-387` has a Jobs sidebar entry, and `Console.tsx` also draws a Jobs tile. | G5 |
| Suggestion list about 190px tall; detail pane scrolls and "View docs" cut off | CONFIRMED (likely) | `command-line/CommandLine.tsx:191` has a fixed `max-h-72` on the list. `CommandDetailCard.tsx:~108-120` puts "View docs" with `mt-auto` inside the card. Nothing in the code sizes the list to the viewport or pins the link. Check the rendered heights on bench. | G4 |
| 22 of 30 groups have no description; the group card shows only a count | CONFIRMED | `CommandDetailCard.tsx:~100` renders only `commandCount` for a group. In `packages/cli/scripts/command-tree.json`, exactly one `groupDescription` key exists (legal). | G4 |
| Group "View docs" has no anchor | CONFIRMED | `CommandDetailCard.tsx:111` passes `[]` for a group, so `commandDocHref` returns no `#`. The anchors already exist: `packages/www/src/content/docs/en/cli-application.md` has `cli-local-group-<g>` for all 32 groups, including feedback. | G4 |
| Groups with no docs section (advisory, auth, notices, plan, provider, stack, vault) | PARTLY FIXED | All seven now have `cli-local-group-*` anchors and command anchors in the docs page. Whether a section body exists is a Part A question. | docs |
| 9th item pre-highlighted on focus | CANNOT VERIFY | `useCommandLine.ts:108` starts `active` at 0. `CommandLine.tsx` calls `setActive` on `onMouseEnter`, so a stationary pointer over the opening list would highlight whichever row sits under it. Check on bench with the pointer elsewhere. | G4 |
| `rdc machine st` shows "has no 'st'" | CONFIRMED | `packages/shared/src/command-line/diagnose.ts:~86` (`pathProblems`) flags any word that extends no command. There is no check for a prefix of a command or for the caret position. | G4 |
| Usage line shows the current machine while the example shows `prod-1` | CONFIRMED (by design) | `shared/src/command-line/usage.ts:33-45` fills positionals from the unlocked config (`source`). The example text is separate. | G4 |

**Runs list and Job details**

| Item | Status | Evidence | Cause |
|---|---|---|---|
| Job page broken: `contract_version_mismatch`, "Retry", empty Steps | CONFIRMED (the behaviour) | `hooks/useJobStream.ts:~150-170` polls `job logs` and `job status` through live exec. The 409 comes from `packages/cli/src/services/serve/server.ts:171-177`. `api/console.ts:~208` turns it into `ConsoleStreamError` with the message `contract_version_mismatch`. `JobDetail.tsx:~78` prints `error` raw. The mismatch handling in `ResultView.tsx:193` is not used here. Why the bench executor is on a different version cannot be seen from code. | G1 |
| "Job details" on only some runs | CONFIRMED | `runs/RunBlock.tsx:199` draws the link only when `run.jobId && run.machine`. Only detached runs have a job id, so a failed run or a quick `machine list` has none. | G1 |
| Job title is the raw id; errors are codes | CONFIRMED | `JobDetail.tsx:~63` uses `PageHeader title={jobId}`. Errors print raw (see G1). | G1 |
| "Retry" is ambiguous | CONFIRMED | `ReadRetry.tsx` renders `sessionRetry` = "Retry", and its handler only re-reads (`refresh` bumps `nonce`). It does not re-run the command. | G1 |
| Runs drawer stays open over the job page | CONFIRMED | The "Job details" `<Link>` in `RunBlock.tsx:199` does not close the panel. `RunPanelContext` closes it only through `setOpen(false)` on the close button (`RunPanel.tsx:88`). No route listener exists. | G5 |
| Expanded run output is raw JSON; no "Run fix" | CONFIRMED | `RunBlock.tsx` `TailBody` prints the decrypted tail in a `<pre>`. Nothing parses `errors[].message` or offers a fix. | G2 |
| `ai_turn` green check inside a failed run | CONFIRMED | `components/console/StepTimeline.tsx:97-112` `storedSteps` sets `done: true` for every stored step. `ai_turn` is a timing leg of an AI-originated call (`packages/cli/src/services/serve/request-timing.ts:88`). It has a label, `stepLabelAiTurn`. | G2 |
| Run duration 0s versus a 4,868 ms step | CANNOT VERIFY | `RunBlock.tsx:49-52` formats `endedAt - startedAt` in whole seconds. Compare the stored `startedAt` and `endedAt` of that run on bench. | G2 |
| Job page view creates sessions and bumps the config version | CANNOT VERIFY | The exec session is cached only in memory per tab (`api/executor-session.ts`, `providers/ConfigSessionProvider.tsx:769`). Every full page load or new tab opens and grants a session, which logs `config.executor.session_granted` (`private/account/src/services/config.service.ts:3974`) and re-writes the grant row. "Active sessions" on the Activity page comes from the session list API, and what it counts was not traced. On bench, count the 191 by type and compare the config version before and after a bare page load. | G1 |

**Chat**

| Item | Status | Evidence | Cause |
|---|---|---|---|
| Feedback prompt shown as a user message | CONFIRMED | `components/ai/chat/ConversationView.tsx:339` calls `send(tf('share.prompt', …))`, which sends it as an ordinary user turn. The text is `aiFeedback.json:59`. | G3 |
| Assistant does not say it has no tool for `advisory`; no `--help` | CONFIRMED (likely) | Tools are generated from the registry (`packages/cli/src/services/ai/tools.ts:~181-530`). No help or list tool was found and no capability-gap prompt. Verify by asking the chat about `advisory` on bench. | G3 |
| Bars in "Used in this session" have no legend or tooltip | CONFIRMED | `components/console/StepBreakdown.tsx:~215-262` has one `aria-label` on the whole bar. Segments carry only `data-step`, with no `title`. | G2 |
| "Recent conversations" duplicates the sidebar Recents | CONFIRMED | `components/ai/chat/ChatEmptyState.tsx:74` and `components/sidebar/SidebarChats.tsx:80`. | G3 |

**Inventory**

| Item | Status | Evidence | Cause |
|---|---|---|---|
| AI credits tile conflicts with Settings → Usage | CONFIRMED | `components/inventory/UsageStrip.tsx:111-121` always shows "N credits left" and "Request more". `pages/UsageOverview.tsx:95-100` checks `credits.entitled` (`hooks/useAiCredits.ts`), which the tile ignores. | G6 |

**Settings modal**

| Item | Status | Evidence | Cause |
|---|---|---|---|
| Personal and organization settings mixed | CONFIRMED | `lib/nav-config.ts:246-290` groups the tabs with separators only (`SettingsShell.tsx:~13`) and no headings. Members, Language and Notifications are lumped together. | G7 |
| Language in 3 places | CONFIRMED | `sidebar/NavUser.tsx:6,27` (user menu), `settings/LanguageSettings.tsx`, and the `Your preferences` card (`i18n/locales/en/ops.json:9`). The third component was not opened. | G7 |
| Nav label differs from page title | CONFIRMED | `settings.json:58` "Communications" against nav "Notifications". `settings.json:16` "Account Settings" against nav "Account". "Overview" against "Usage" (`nav-config.ts:249`, `nav.json:29`). | G7 |
| Account page about 1.5k words in one scroll | CANNOT VERIFY | `pages/Settings.tsx` is 663 lines. A word count and the rendered length need the page open. | G7 |
| Raw event codes shown | CONFIRMED | `pages/Settings.tsx:254-256` prints `items[0].title`. `pages/ConfigStorage.tsx:277` has `rowLabel={(event) => event.type}`. | G7 |
| URL does not change between sections | ALREADY FIXED | `components/settings/use-settings.ts:1-8` and `SettingsDialog.tsx` link tabs as `#settings/<slug>`. Each tab already deep-links by hash. The operator probably saw only the path stay the same. | n/a |
| Email shown twice with no name | CONFIRMED | `sidebar/NavUser.tsx:77-79` sets `displayName = name \|\| email`, and line 117 prints `{email}` again. | G7 |
| Close × overlaps "Open as full page" | CONFIRMED (likely, from geometry) | The dialog close button is `absolute top-4 right-4` (`ui/dialog.tsx:54`). The full-page link is `justify-end` at the top of the pane (`SettingsShell.tsx:124-133`). | G7 |
| Language section has no heading or docs link | CONFIRMED (likely) | `LanguageSettings.tsx` is 61 lines. A heading in it was not checked. | G7 |

## Shared root causes

- **G1, the job page reads a live exec and shows raw errors.** `useJobStream` goes through the live exec path on every poll. Any executor problem (version skew, locked session, redeploy) leaves the page empty with a raw code. The "Job details" link exists only for runs that have a `jobId`, so failed and synchronous runs have no detail page. A fix would give every run a detail view built from the stored row (state, error, steps, sealed tail), and keep the live read only for runs in flight. One caveat: the stored run row (`ConsoleRun`) carries `errorCode` and `steps`, not the error text.
- **G2, stored run data is rendered without interpretation.** Stored steps are always marked done. The run duration is in whole seconds. The tail is shown as raw text. Bars have no tooltip. One readable "run result" renderer would cover all of these.
- **G3, the chat layer lacks a hidden-action path and a capability-gap path.** The same cause explains the feedback prompt appearing as a user message and the assistant not saying what it cannot do.
- **G4, the command-line core has no group metadata and no prefix tolerance.** It covers group descriptions, group doc anchors, the `st` diagnostic, the usage placeholder and the list sizing. These are shared-package changes.
- **G5, run history, execution and job naming are mixed.** The Console page, the Runs dock, the Jobs page and "Job details" overlap, and the drawer never closes on navigation.
- **G6, entitlement is not checked in the Inventory tile.**
- **G7, the settings modal has no personal/organization split and no label discipline.** This covers the grouping, duplicate Language, label mismatches, the email twice, the raw codes and the close/full-page overlap.

## Questions for the operator

1. **Where does the command input live?**
   - (a) A dock at the bottom of every page with tabs "Terminal | Runs", like VS Code. This is the recommended default, because the dock already exists.
   - (b) A command box on the Console page itself, with output below it.
   - (c) Both, with the dock shortcut opening the Console page.
2. **What do the pieces "Console", "Runs" and "Jobs" mean?**
   - (a) Console is the place to run commands, Runs is the history of everything run, and Jobs is merged into Runs, where a long-running run shows a job view. This is the recommended default.
   - (b) Keep Jobs separate for background jobs only.
   - (c) Rename the drawer to "Terminal" and keep Runs as the history page.
3. **What do failed runs link to?**
   - (a) Every run gets a "Details" page built from stored results, and live machine reads are only for runs in flight. This is the recommended default.
   - (b) Only runs that created a job get a page, as today.
4. **What should "Retry" be called?**
   - (a) "Reload" for the re-read, plus a separate "Run again" with a confirmation. This is the recommended default.
   - (b) Only "Reload", and no re-run from this page.
5. **Does the Runs drawer close when a job is opened?**
   - (a) Yes, it closes on navigation. This is the recommended default.
   - (b) It stays open but moves aside.
6. **What does the suggestion popup do?**
   - (a) It sizes itself to the available space, nothing is highlighted until an arrow key is pressed, and the "View docs" link stays pinned. This is the recommended default.
   - (b) It opens on the first item.
7. **When is a command typo reported?**
   - (a) Only after a space or Enter, never while a valid prefix is being typed. This is the recommended default.
   - (b) After a short typing pause.
8. **What does the usage line show for a machine?**
   - (a) A generic placeholder such as `<machine>`, with real names only in the examples. This is the recommended default.
   - (b) The current machine.
9. **Where do group descriptions come from?**
   - (a) A one-line description per CLI group, written once in the CLI source and shown in the console and the docs. This is the recommended default.
   - (b) Generated by a model from the command summaries.
10. **How does the chat handle feedback and missing tools?**
    - (a) The feedback button starts a hidden, system-labelled step and shows only the assistant's question cards. This is the recommended default.
    - (b) Show the prompt in the transcript, labelled as a system note.
11. **What should the assistant do when it lacks a tool or `--help`?**
    - (a) Add a read-only "list or describe command" tool and have the assistant state a missing capability in its first sentence. This is the recommended default.
    - (b) Only the first-sentence statement.
12. **What does the Inventory AI-credits tile show when the org uses its own provider?**
    - (a) `Using your own provider`, with no request link. This is the recommended default.
    - (b) Hide the tile.
13. **Is Settings a modal or a page?**
    - (a) Keep the modal and add two labelled groups, `Your account` and "Organization". This is the recommended default.
    - (b) Move to a full page with a left menu. The modal already has a full-page link, so this is cheap.
14. **Where does Language live?**
    - (a) Only in the user menu, plus one Settings tab with a heading. Remove it from `Your preferences`. This is the recommended default.
    - (b) Only in Settings.
15. **How are nav labels and page titles aligned?**
    - (a) Use the nav label as the page title ("Notifications", "Usage", "Account"). This is the recommended default.
    - (b) Rename the nav entries to match the page titles.
16. **How is the long Account page split?**
    - (a) Tabs "Profile", "Security" (password, passkeys, 2FA, devices) and "Preferences". This is the recommended default.
    - (b) Collapsible sections on one page.
17. **How are event codes shown in activity lists?**
    - (a) A readable sentence with relative time, with the code in a tooltip. This is the recommended default.
    - (b) Sentence only.

Part D needs no new surfaces. G1 and G2 are the pilot ("Job detail"), and G4 changes `packages/shared/src/command-line` and the CLI source.
