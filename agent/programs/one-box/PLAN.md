# One text box, one run card, and recipes that guide from an empty system

Ordered by the operator on 2026-12-28. This file is the whole plan: it carries no boxes, is not promoted, and work starts in parallel at once. Quality of use comes first, and a later 5.0.0 is accepted for it. The two clickable previews that the operator tried and approved are the measure of the look; the lead keeps them.

## Decisions of the operator

- A single text box on the screen. `rdc` and a space at the start turns it into a command line with suggestions and help; everything else goes to the assistant.
- The assistant may read commands typed by hand, as today, with a visible sign on every card and a setting to turn it off.
- A known command without `rdc` is only offered, never run.
- Commands without an open conversation land in a standing thread, "My commands", which the assistant never reads. (2026-12-29: it is a filter of the list of runs.) <!-- style-ok -->
- Recipes from Rediacc let early users discover the strong parts. On an empty system the page asks "There is no server here yet. Add one now?", and a plain yes goes forward. A recipe chosen on an empty system guides through what is missing.
- One checked list before several changes. A warning is a triangle with a number and a popup. Order inside a card: drawing and steps, whole time, result.
- Free use stays cheap, paid use comes first: a command typed by hand never costs a model call.

## Where it stands

State of 2026-12-29. "Done" means on the branch with its tests. A step names the minute from which the test system of the operator has it.

**Track A: the text box**

- ✅ Step 1, the checked list: the assistant shows several changes as one list. With it 54 of 65 measured requests were right, without it 45.
- ✅ Step 2, commands in the box of the chat, on the test system since 2026-12-29 07:49 UTC. The Terminal panel and its own line are gone. Since 09:45 UTC a slash opens one menu of nine entries, and one small sign beside Send, or `/runs`, says what runs, what failed and what waits.
- ✅ Step 3, the sign "The assistant can read this", the setting per person and the default of an organization.
- ✅ Step 3, "My commands": a filter of the list of runs and no second kind of conversation. <!-- style-ok -->
- 🔶 Step 4, phone, screen reader and the states without an assistant: built with the box, its four browser tests still have to run.

**Track B: one card, one question, one drawer**

- ✅ Step 1, runs live above the panels, and a closed panel loses nothing.
- ✅ Step 2, one card in the chat, on the form page, on the page of a run and on the pages of servers and apps.
- ✅ Step 3, one question in place of the two dialogs. Who has to confirm what is unchanged.
- ✅ Step 4, the drawer: the same box on every page, without the Terminal panel.
- ⬜ Step 4, the menu: "Commands" in place of "Console", as one page with the recipes, then the tiles, then all commands.

**Track C: goals and recipes**

- ✅ Step 1, the reading of a system and the steps from it, tested on made-up systems.
- ✅ Step 2, the question, the dots, "Not now" kept with the account, "Continue setting up".
- 🔶 Step 3, the first set: written, and each one still needs its real run on an empty and on a full test system before it is offered.
- ✅ Step 4, the places on the pages and in the empty chat; behind `/` they come with the box. "Save as our recipe" is not in the first version.
- ✅ Step 5, "Get started" shows the same goals.

**Added by the operator on 2026-12-29**

- ✅ No button for the Terminal in the corner of the chat. While something runs, has failed unseen or waits for the person, one small sign stands beside Send; a press on it or `/runs` opens a small list above the box. On other pages the small opener of the assistant stays and carries the same sign. It replaces the pill of each run and the notices that say the same.
- ✅ `/` becomes one menu for everything the chat can do, and no longer the list of `rdc` alone. "Do" has Commands, Recipes and Runs; "This chat" has New chat, Context, Model and Share; "More" has Settings and Help. Typing on finds these first and the matching commands below them; a command that is chosen goes into the box and does not run. A slash inside a sentence and a path stay text. `rdc` and a space works as before.

**Before the operator tries it:** all tests of the portal and of `rdc`, the browser tests of the box, then the shared package, the server, the command service and the page on the test system, in this order.

## The pieces and their names

These names are fixed, so that the tracks meet without waiting for each other. All paths are under `private/account/web/src`.

| Name | Place | What it is |
|---|---|---|
| `RunCard` | `components/run-card/RunCard.tsx` | The one card. Props: `run: RunView` and `place`, one of `chat`, `drawer`, `form`, `run`, `resource`. |
| `RunView` | `lib/runs/run-view.ts` | What the card shows, made from a live run, a stored row or a chat command. No component reads a source on its own. |
| `RunsProvider`, `useRuns()` | `lib/runs/RunsProvider.tsx` | Runs live here, above every panel: `start(route, approval?)` answers the run id; `runs`, `byId`. Closing a panel or changing the page stops nothing, and a config change on the result line is always saved. |
| `Confirm` | `components/run-card/Confirm.tsx` | The one question, in place, with three strengths: start, passkey, typed name. The rule for which one stays where it is. |
| `ChangeList` | `components/run-card/ChangeList.tsx` | The checked list. Props: `steps`, `onStart`, `onChange`, `onCancel`. It takes steps from the assistant, from a recipe and from several pasted commands. |
| `System`, `readSystem()` | `lib/goals/system.ts` | What is there: servers (prepared or not), apps (running or not), rights, plan, lock. Read from the open config and what the page knows already, never from a model. |
| `Goal`, `stepsFor(goal, system)` | `lib/goals/goals.ts` | A recipe from Rediacc: what must be there first, how to make it so, what stays behind. |
| `GoalQuestion` | `components/goals/GoalQuestion.tsx` | One question at a time, "Yes" and "Not now", with the dots. |

## What exists already and is reused

Most of the parts are in the product today. The work is to join them and to delete the copies, not to write them again. Each track names in its report what it reused, changed, wrote new and deleted.

- **Commands in a text box:** suggestions, the reading of a half line, its faults and the history are in `packages/shared/src/command-line`; the box with its keys and its explaining card is in `components/console/command-line`. Track A brings them into the chat's own box, `components/ai/chat/Composer.tsx`, and the separate prompts go.
- **The search for commands:** `components/console/CommandPalette.tsx` stays and gains one entry.
- **The run card:** `components/ai/timeline/RunCardTabs.tsx` and the parts beside it move to `components/run-card` with the look they have. The older displays are deleted.
- **Commands typed by hand in a conversation:** `components/ai/chat/user-runs.tsx` works today and becomes a user of `RunsProvider`.
- **Really new:** the checked list, the one place where runs live, the standing thread with its sign and setting, and the goals with their questions.

## Nothing stays twice

A step that brings a new part removes the old one in the same step, or names the step that does. The end of the program is one of each.

| Double | Stays | Goes with |
|---|---|---|
| `lib/runs/run-list.ts` and `useRecipeRunner.ts` | `run-list.ts` | the next step of track A; the single approval of a team recipe is kept |
| `ChangeList` and the list in `RecipesDialog.tsx` | `ChangeList` | track A |
| `GoalProgress` and `FormSteps` | `FormSteps`, moved out of the chat, with one more state for a finished step | track C, before a page shows a goal |
| the look of `GoalQuestion` and the frame of the existing cards | the frame; the question is one sentence and two buttons in it, since `QuestionCard` is made for the questions of a model | track C, before a page shows a goal |
| the goals and the list of steps in `Onboarding.tsx` | the goals | track C, "Get started" |
| the list of runs in `RunPanelContext` and `RunsProvider`, the live part of `RunBlock` and the card | `RunsProvider`, `RunCard` | track B, the card in the Terminal |
| the step list and result frame of the form page and the run page | `RunCard` | track B, the card there |
| the two dialogs that confirm | `Confirm` | track B |
| `RunPanel`, `RunDock`, `TerminalRuns`, `PanelPrompt` | the one box and the drawer | track B, the drawer |

## Track A: the text box

1. The checked list for the assistant, as it is being built, with `ChangeList` as its page.
2. The box learns commands on the chat page: the mark `rdc` at the start, suggestions with one explaining card, Tab, arrows, Escape, one history, `/` for recipes. A half command names the gap and offers the form. `rdc` inside a sentence changes nothing.
3. The sign "The assistant can read this" on each card typed by hand, the setting per person, the default of an organization, and the standing thread.
4. Phone width, screen reader, and the states without an assistant (own installation without a provider, no minutes left).

## Track B: one card, one question, one drawer

1. `RunsProvider` above the panels, with the found faults of the Terminal as its tests: a run is visible while it goes, a closed panel loses nothing, a second command does not silence the first.
2. `RunView` and `RunCard`, moved out of the chat without a change of its look; then the Terminal, the form page, the run page and the machine pages use it. The older displays are deleted.
3. `Confirm` in place of the two dialogs. Who has to confirm what is not touched.
4. The drawer on every page with the same box; the Terminal panel, its tabs and the command line above the forms go. "Console" in the menu becomes "Commands"; the search gains "Run a command".

## Track C: goals and recipes

1. `readSystem` and `stepsFor` as plain functions, tested on made-up systems: empty, a server that is not prepared, prepared without an app, two servers, a stopped app, locked, no right to add a server, a plan without the console, an own installation.
2. `GoalQuestion`, the dots, "Not now" kept with the account, "Continue setting up" on return. Progress is read from the system each time and stored nowhere.
3. The first set, each only when the product does it and after one run on an empty and one on a full test system: add a first server, install a ready-made app, copy an app, copy an app to a second server, update on a copy first, undo a delete, back up and test the restore, back up every night, move an app, an own address, invite a colleague.
4. The places: the empty chat (three at most), behind `/`, on top of "Commands", one next idea after a success, "Save as our recipe".
5. "Get started" shows the same goals, and the assistant reaches them with one tool. Goals and list replace the third mechanism.

## Rules

- A test that is red first, for every rule in this file. The approved previews are compared at 1100 and 390 px, with the keyboard alone, and in German.
- What must be confirmed, by click, passkey or typed name, is decided exactly as today. No track changes that rule, the sealed config or the policy.
- No model in the comparison of a goal, and none for a command typed by hand.
- Nothing is made in silence: a recipe names what it leaves behind before it starts, and the end offers to clean up.
- One question on the screen, and none that comes back by itself after "Not now".
- Texts are written in English first and translated once per larger step into all languages.
- Each step lands alone, works alone and goes to the test system, where the operator tries it.

## Added after the first reading by the two building sessions

- `start` answers `{ runId, ended }`, since the form page, recipes and secrets wait for the end. The stored list hook is renamed to `useRunIndex`.
- Track B step 1 covers every place that starts a run today: the Terminal, the form page, "Run again", recipes, the secrets tab and "Check now".
- A reload or a closed browser tab still ends the listening. While a run goes that can change something, leaving the page asks first. A lock during a run never loses a change in silence: it is saved, or the page says what is done on the server and not yet in the settings, with the way to repair it.
- The provider drops the values and the approval of a run once it has ended.
- `ChangeList` takes `steps` (`ListStep`: `entry`, `params`, `positionals`), `check` (what is in the way and worth to know, or "checking", or failed), `runs` (the run id of each step once it started), `leaves`, `onStart`, `onChange` and `onCancel`.
- A list made without the assistant is checked by the executor through one route and started by the page itself, step by step, each with the question it has today. The assistant's list keeps its stricter road.
- One runner for several commands, `lib/runs/run-list.ts`, made from the runner of the team's recipes, whose single approval stays as it is. It lives above the panels; a lock or a reload stops it before the next step, and the list says what ran.
- The form popup gets a second way in, for a half command and for the first server.
- `RunCard` has two open places, `badges` and `actions`, for what only the chat knows.
- The unlock that a run needs is part of `Confirm`.
- After a run that changed the config the pages behind it show the new state.
- `UserRunCard` stays for the website until the website moves in a step of its own.
- The menu word changes in the portal only; the help pages follow in a step of their own, and addresses stay.

## Order

Track A continues with its first step, track B starts with the provider and the card, and track C starts with the plain functions. They meet twice: when `RunCard` and `ChangeList` stand (the box and the recipes use them), and at the drawer, which needs the box. The full check runs once per larger round, and each round goes to the test system before the next one begins.
