# PLAN: one text box for the assistant and the commands, one card for every run, and recipes that lead from an empty system to a running app

Status: approved -- ASKED:2026-12-28T19:01Z (operator approved the design; the order of 2026-12-31 turns the program file into this plan)
Owner: d778be9d.
First-Seen: 2026-12-31.
Updated: 2026-12-31.
Priority: P1 -- 5.0.0 waits for the text box and the recipes (R6); both are built, and no recipe has a recorded run from its first to its last step on a real server.
Depends-On: no-dep -- each box names its own edges on its "Depends on:" line, so the first boxes start at once
Concurrency: parallel -- OB17 and OB18 start together (OB17 changes code and tests of the portal, OB18 adds one new browser test); OB19 to OB22 are live and wait for a test machine; OB23 waits for the catalogue of ready-made apps; OB24 to OB26 are designs and share no file with the others. After 5.0.0: OB27 to OB34 by the files each box names, and only OB31, OB32 and OB34 share files of the recipes, one after the other.
Owns: agent/plans/PLAN-one-text-box.md, agent/programs/one-box/PLAN.md, private/account/web/src/components/goals/**, private/account/web/src/lib/goals/**, private/account/web/src/components/run-card/**, private/account/web/src/lib/runs/**, private/account/web/src/components/console/recipes/**, private/account/e2e/tests/27-console/27-07-one-text-box.test.ts
Live-Proof: bench -- the text box, the card and the recipes are part of the web page of the account server and use its command service

## Rulings

- R1 (ASKED:2026-12-28T18:19Z): several changes of one request come as one checked list, still in 5.0.0. A separate planning assistant is not built.
- R2 (ASKED:2026-12-28T18:54Z): one text box is the goal. Quality of use comes first, and a later 5.0.0 is accepted for it.
- R3 (ASKED:2026-12-28T19:01Z): the assistant reads commands typed by hand by default, with a visible sign on every card and a setting to turn it off. A known command without `rdc` is only offered, never run. What is typed while no conversation is open is never read by the assistant.
- R4 (ASKED:2026-12-28T19:01Z): recipes from Rediacc show the strong parts. On an empty system the page asks for a first server, and a plain yes goes forward. A recipe chosen on an empty system leads through what is missing.
- R5 (ASKED:2026-12-28T19:13Z): the work began without boxes. The order of 2026-12-31 ends that.
- R6 (ASKED:2026-12-28T20:27Z): 5.0.0 waits for both, the text box and the recipes.
- R7 (ASKED:2026-12-29T04:36Z): the menu says "Commands", one page with the recipes, the tiles and all commands.
- R8 (ASKED:2026-12-29T05:59Z): no button for a Terminal. One small sign beside Send, and `/runs`, only while something runs, has failed unseen or waits.
- R9 (2026-12-29T08:02Z, remark of the operator on the first build): a slash opens one menu for everything the chat can do, and no list of `rdc` alone.
- R10 (ASKED:2026-12-29T11:46Z): a recipe asks one question at a time, and each step that changes an original app asks for the passkey by itself where the organization has no policy.
- R11 (ASKED:2026-12-29T12:21Z and ASKED:2026-12-29T12:49Z): the passkey works over `rdc --proxy` before 5.0.0, with the hosted command service and with one that a customer runs. Nobody copies a key by hand (2026-12-29T12:54Z).
- R12 (ASKED:2026-12-29T15:43Z): adding a new server and setting it up in the form of the chat takes one touch of the passkey, for exactly this server.
- R13 (2026-12-27, default that was told and stands): apps of other makers are named plainly, with "not affiliated" and without logos.

Rules of the program that stay: no model in the comparison of a recipe with a system and none for a command typed by hand; progress is read from the system and stored nowhere; what a recipe leaves behind is named before it starts; one question on the screen, and none that comes back by itself after "Not now"; no recipe is offered before it ran on an empty and on a full test system; a new part removes the old one in the same step.

## Context (checked 2026-12-31 against the tree)

1. The design notes are "One text box for words and commands", "Recipes from us, and the first question on an empty system", "Terminal, chat, Console and Runs" and "Run card of the assistant's chat" (28 December 2026). The lead keeps them with the two clickable previews. The program file agent/programs/one-box/PLAN.md points here since today.
2. Three tracks built it between 28 and 31 December: the text box, the card, and the recipes.
3. Twelve recipes are written (private/account/web/src/lib/goals/set/index.ts) and seven are offered: add a server, a small sample app, a copy, a tested backup, undo a delete, move an app, invite a colleague. Five carry `offered: false` with the reason in their file.
4. The rule "offered only after a run on an empty and on a full test system" is not kept: the seven are offered, and the notes show looks at their first steps on the eu bench and no recorded run to the end. OB19 to OB21 close this.
5. The assistant does not know that the recipes exist: neither the prompt nor the tools under packages/cli/src/services/ai name them. The program file had this step as done; only its other half, "Get started", is (OB15).
6. The doubles that the program file still listed are gone, with two left: the card of a typed command in the shared chat parts (OB33) and the list of first steps on the website (OB34).
7. The list of reachable addresses for the assistant is written and wired to no chat. That work is box AN2 of agent/plans/PLAN-apps-on-the-internet.md and has no box here.
8. The recipes for Nextcloud, GitLab and Grafana are boxes BP10 and BP30 of agent/plans/PLAN-chat-app-installs.md. Its box BP12 holds the token of Cloudflare: in a chat a token that sees more than one domain is refused today, and at a terminal it brings a warning (packages/cli/src/services/provision/cloudflare-token-scope.ts:32).
9. agent/plans/PLAN-chat-surface.md owns the folder of the chat and has two boxes open. A box here that needs a change there names the file.

Retired by a ruling: a separate planning assistant (R1), the Terminal panel with its button and tabs (R2, R8), a slash that lists commands alone (R9), a second kind of conversation for typed commands (2026-12-29: a filter of the list of runs), and "Let a connected AI look, not change" as a recipe (not in the program of 2026-12-28).

## Boxes

### Phase 1: the text box (built)
Wire: none -- everything here has stood on the pages of the portal since 29 December 2026
- [x] OB1 [writer] packages/shared/src/ai/change-list.ts, private/account/web/src/components/run-card/ChangeList.tsx: several changes of the assistant, of a recipe or of pasted lines come as one checked list with one Start. Accept: `cd packages/cli && npx vitest run src/services/serve/__tests__/ai-change-list.test.ts src/services/serve/__tests__/ai-list-route.test.ts`
    (ticked) 2026-12-31T21:37:45Z by d778be9d: landed commit:adc0806464 and account aa2016cf (commit:2011b01fb3), one runner account 8b1690d4 (commit:2011b01fb3); both test files rc=0 on 2026-12-31 at ff23a96a86
- [x] OB2 [writer] private/account/web/src/components/console/command-line/box-mode.ts, private/account/web/src/components/ai/chat/BoxCommand.tsx: `rdc` and a space at the start make the box a command line, a known command without it is only offered, half a command can be filled in as a form, and the box takes commands without an assistant. Accept: `cd private/account/web && npx vitest run src/components/ai/chat/__tests__/box.test.tsx`
    (ticked) 2026-12-31T21:52:27Z by d778be9d: landed account b21fb613 (commit:84e39c01d8); a typed command keeps its card after a reload account fc6d36b3 (commit:403b801935); src/components/ai/chat and src/components/console/runs 474 passed, rc=0 on 2026-12-31 at ff23a96a86
- [x] OB3 [writer] private/account/web/src/components/ai/chat/SlashMenu.tsx, private/account/web/src/components/console/runs/RunSign.tsx: a slash opens one menu of nine entries with the matching commands below them, and one small sign says what runs, failed or waits (R8, R9). Accept: `cd private/account/web && npx vitest run src/components/ai/chat src/components/console/runs`
    (ticked) 2026-12-31T21:52:27Z by d778be9d: landed account 9088aff8 (commit:0e7af666e6) and account 87155b10 (commit:6571a065ee); src/components/ai/chat and src/components/console/runs 474 passed, rc=0 on 2026-12-31 at ff23a96a86
- [x] OB4 [writer] private/account/web/src/components/ai/chat/OwnRunSign.tsx, private/account/web/src/components/console/ai-providers/OwnRunsCard.tsx: the sign on each typed command, the setting of a person and the default of an organization (R3). Accept: `cd private/account/web && npx vitest run src/components/ai/chat/__tests__/user-runs.test.tsx`
    (ticked) 2026-12-31T21:52:27Z by d778be9d: landed account e5c888ca (commit:2011b01fb3); the server holds the rule too account 278240ee (commit:2011b01fb3); src/components/ai/chat and src/components/console/runs 474 passed, rc=0 on 2026-12-31 at ff23a96a86
- [x] OB5 [writer] private/account/web/src/components/console/runs/RunFilters.tsx, private/account/src/services/console-run.service.ts: the commands typed outside a conversation are a filter of the list of runs, with an entry of their own beside the chats. Accept: `cd private/account && npx vitest run tests/integration/console-run-store.test.ts`
    (ticked) 2026-12-31T21:37:45Z by d778be9d: landed account b21fb613 (commit:84e39c01d8); console-run-store rc=0 on 2026-12-31 at ff23a96a86

### Phase 2: one card, one question, one place for runs (built)
Wire: none -- every page of the portal has used these parts since 29 December 2026
- [x] OB6 [writer] private/account/web/src/lib/runs/RunsProvider.tsx, private/account/web/src/lib/runs/run-list.ts: runs live above every page and panel, a closed panel loses nothing, and leaving the tab asks first while something changes. Accept: `cd private/account/web && npx vitest run src/lib/runs`
    (ticked) 2026-12-31T21:32:49Z by d778be9d: landed account 5314e835 (commit:2011b01fb3); src/lib/runs rc=0 on 2026-12-31 at ff23a96a86
- [x] OB7 [writer] private/account/web/src/components/run-card/RunCard.tsx: one card in the chat, on the form page, on the page of a run and on the pages of servers and apps. Accept: `cd private/account/web && npx vitest run src/components/run-card`
    (ticked) 2026-12-31T21:32:49Z by d778be9d: landed account 18adae23 (commit:8dde382d26); src/components/run-card rc=0 on 2026-12-31 at ff23a96a86
- [x] OB8 [writer] private/account/web/src/components/run-card/QuestionCard.tsx, private/account/web/src/components/console/useRunQuestion.tsx: one question before a command, in place, for a person and for the assistant; who has to confirm what is unchanged. Accept: `cd private/account/web && npx vitest run src/components/console/__tests__/confirm-run.test.tsx`
    (ticked) 2026-12-31T21:59:49Z by d778be9d: landed account 8f870ff7 (commit:8dde382d26) and account dc6c89c9 (commit:8dde382d26); confirm-run without a failure on 2026-12-31 at ff23a96a86, in a run of 231 files whose one red is a billing page that passes alone
- [x] OB9 [writer] private/account/web/src/components/ai/drawer/AiPanel.tsx, private/account/web/src/pages/console/Commands.tsx: the same box on every page without the Terminal panel, and "Commands" as one page (R7). Accept: `cd private/account/web && npx vitest run src/pages/console src/components/ai/drawer`
    (ticked) 2026-12-31T21:59:49Z by d778be9d: landed account b21fb613 (commit:84e39c01d8) and account 228428b1 (commit:2adafd350d); src/components/ai/drawer rc=0, and src/pages/console without a failure on 2026-12-31 at ff23a96a86, in a run of 231 files whose one red is a billing page that passes alone

### Phase 3: the recipes (built)
Wire: none -- the recipes have stood in the empty chat, on "Commands", on "Get started" and on the pages of servers and apps since 29 December 2026
- [x] OB10 [writer] private/account/web/src/lib/goals/system.ts, private/account/web/src/lib/goals/goals.ts: the reading of a system and the steps that are missing on it, as plain functions with made-up systems. Accept: `cd private/account/web && npx vitest run src/lib/goals`
    (ticked) 2026-12-31T21:32:49Z by d778be9d: landed account c51b8014 (commit:1dd03c1a9c); src/lib/goals rc=0 on 2026-12-31 at ff23a96a86
- [x] OB11 [writer] private/account/web/src/components/goals/GoalQuestion.tsx, private/account/web/src/components/goals/ContinueSetup.tsx: one question with the dots, "Not now" kept with the account, and "Continue setting up". Accept: `cd private/account/web && npx vitest run src/components/goals src/lib/__tests__/goals-not-now.test.ts`
    (ticked) 2026-12-31T21:32:49Z by d778be9d: landed account 225c43cb (commit:1dd03c1a9c) and account fa5ab3c6 (commit:1dd03c1a9c); both rc=0 on 2026-12-31 at ff23a96a86
- [x] OB12 [writer] private/account/web/src/lib/goals/set/index.ts: twelve recipes as data, each with its way, what it leaves behind and whether it is offered. Accept: `cd private/account/web && npx vitest run src/lib/goals/set`
    (ticked) 2026-12-31T21:32:49Z by d778be9d: landed account 1463b3d8 (commit:1dd03c1a9c) and account 78b858ee (commit:1dd03c1a9c); rc=0 on 2026-12-31 at ff23a96a86. Written and tested on made-up systems, not run on a server: OB19 to OB21
- [x] OB13 [writer] private/account/web/src/components/goals/GoalPlace.tsx, private/account/web/src/components/goals/GoalsProvider.tsx: the places of the recipes, one next idea after a success, the offer to clean up at the end, and the cards of a recipe staying in the chat it began in. Accept: `cd private/account/web && npx vitest run src/components/goals`
    (ticked) 2026-12-31T21:32:49Z by d778be9d: landed account d68a774e (commit:8dde382d26), account 12b4f3e2 (commit:8dde382d26) and account aa5c68c5 (commit:403b801935); rc=0 on 2026-12-31 at ff23a96a86
- [x] OB14 [writer] private/account/web/src/components/ui/form-steps.tsx: the doubles of the recipes are gone: one display of steps for forms and recipes, one frame for cards, one runner for lists and recipes of a team, one place that holds the runs. Accept: `! grep -rqE "GoalProgress|useRecipeRunner|RunPanelContext|TerminalRuns|PanelPrompt" private/account/web/src --include=*.ts --include=*.tsx`
    (ticked) 2026-12-31T21:41:01Z by d778be9d: landed account 8ac8a426 (commit:1dd03c1a9c), account 8b1690d4 (commit:2011b01fb3) and account b21fb613 (commit:84e39c01d8); the search finds none of the five names, rc=0 on 2026-12-31 at ff23a96a86
- [x] OB15 [writer] private/account/web/src/pages/Onboarding.tsx: "Get started" leads by the recipes to a server and an app; the second factor, the encrypted settings and a second admin stay as plain lines. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/Onboarding.test.tsx src/pages/__tests__/onboarding-plan.test.ts`
    (ticked) 2026-12-31T22:00:39Z by d778be9d: landed account d68a774e (commit:8dde382d26); the tests of "Get started" passed, rc=0 on 2026-12-31 at ff23a96a86
- [x] OB16 [writer] private/account/web/src/components/console/useApprovalRequest.ts: a step of a recipe that changes an original app asks for the passkey where no policy exists, and a recipe offers no step that the organization would refuse (R10). Accept: `cd private/account/web && npx vitest run src/components/console`
    (ticked) 2026-12-31T21:59:49Z by d778be9d: landed account 73159b27 (commit:403b801935) and account 6eed6faa (commit:403b801935); src/components/console without a failure on 2026-12-31 at ff23a96a86, in a run of 231 files whose one red is a billing page that passes alone

### Phase 4: open, belongs to 5.0.0
Wire: none -- every part is on the pages already; these boxes check, prove and repair it, and OB23 only turns on what is wired
- [ ] OB17 [writer] Forty review notes on the files of this plan are open. Eighteen need only their mark, since the code or its test answers them today: 225c43cb.2 .3, 431e2407.1, 12b4f3e2.3, 49b48445.1, 78b858ee.1 .2 .3, 8ac8a426.2 .3, fa5ab3c6.1, 8b1690d4.1 .2 .3, d8618d5a.1, 18adae23.1 .3 and 228428b1.1.
  Two need a change: no test sees the header of the passkey reach the start of a run (dc6c89c9.1, private/account/web/src/components/console/useRunQuestion.tsx), and a comment names servers where the list names apps as well (e710ba1a.1, private/account/web/src/components/run-card/ChangeList.tsx). d68a774e.2 waits for OB32. The others are read one by one; each gets a repair with a test or a reason with its line.
  Control: the new test of the header fails when `useRunQuestion` drops it.
  Accept: `! grep -hA4 -E "^### (225c43cb|431e2407|12b4f3e2|49b48445|78b858ee|8ac8a426|fa5ab3c6|8b1690d4|d8618d5a|18adae23|228428b1|dc6c89c9|e710ba1a|8c001040|8f870ff7|d68a774e|f2214154|62934ab3|2c4eb23b|870f260e|767923fd|bfffda1b|1fd6cba8|d7b32a72|f9b001bd)[.]" agent/reviews/1121-1/*.md | grep -q "^Resolution: open"`
  Needs: none
- [ ] OB18 [writer] private/account/e2e/tests/27-console/27-07-one-text-box.test.ts (new): the browser test that is missing. The four tests 27-03 to 27-06 cover the list of runs, the pictures and the keys of the command line. No browser test covers the checked list from pasted lines, the sign on a typed command with its setting, the filter for typed commands, the menu behind the slash, or a recipe after its first question.
  The test goes through these with the keyboard alone at 1100 and 390 px, once in German, against the made-up command service of the test server. Control: with `GoalPlace` taken off the empty chat the walk of the recipe fails.
  Accept: `cd private/account/e2e && npx playwright test tests/27-console/27-07-one-text-box.test.ts`
  Needs: none
- [ ] OB19 [live] HAND-DRILL The way from an empty system to a running app, by the recipes alone: a new organization on the eu bench without a policy, a first server, its preparation, the small sample app, a copy of it, and the clean-up that the recipe offers at its end. The passkey is asked exactly where the card says so, the page of the app answers, and afterwards no disk, container or address of the app is left but what the product keeps by design.
  It needs a test machine with nothing of value that the command service of the bench can reach, or a command service of its own on the network of that machine. Not on hostinger.
  Accept: the round log holds the number and end of each run, `renet list all --json` and `df -h` from before and after, and no difference that the log does not explain.
  Needs: bench-deploy
- [ ] OB20 [live] HAND-DRILL The other offered recipes on a full test system with two servers: a backup with its test restore, undo a delete, move an app, invite a colleague. Only throwaway apps made for this run. A recipe that does not hold what its card says gets `offered: false` with the reason in its file before 5.0.0. Depends on: OB19.
  Accept: the round log holds one row for each of the four recipes with the numbers of its runs, what was asked, what stayed behind, and the verdict offered or not offered.
  Needs: bench-deploy
- [ ] OB21 [live] HAND-DRILL Recipes that are interrupted: the server is off while the recipe looks at it; the connection is cut while a copy is made; the tab is closed in the middle. Each time the page says what is there and goes on without making a second app or copy. Depends on: OB19.
  Accept: the round log holds the three cases with the text on the page and the list of apps on the machine afterwards.
  Needs: bench-deploy
- [ ] OB22 [live] HAND-DRILL The look at the finished box on the eu bench: words, a command, half a command, several pasted lines, the slash menu, the sign of the runs, the sign on a typed command, the drawer on the page of a server, "Commands", "Get started" and the states without an assistant and with locked settings; wide and at 390 px, in German and in Arabic, and once with the keyboard alone. The approved previews are the measure.
  Accept: the round log holds one picture and one line for each point, and every fault found is repaired or has its item in the worklist.
  Needs: bench-deploy
- [ ] LP-bench [live] The eu bench runs the branch with the text box, the card and the recipes.
  Accept: live-proof bench account-smoke
  Needs: bench-deploy
- [ ] OB23 [writer] private/account/web/src/lib/goals/set/ready-made-app.ts, private/account/web/src/lib/goals/set/__tests__/set.test.ts: the recipe "Install a ready-made app" is offered once an app of the catalogue has its test on a server. It asks which app, since today it knows one name only, and the questions of the app come as the fields of its form. Depends on: PLAN-chat-app-installs.md#BP6, PLAN-chat-app-installs.md#BP34, PLAN-chat-app-installs.md#BV1.
  Control: an app that the catalogue marks as not offered is no choice. Accept: `cd private/account/web && npx vitest run src/lib/goals src/components/goals`
  Needs: none
- [ ] OB24 [lead] The passkey over `rdc --proxy` with the hosted command service (R11). The design "The passkey over rdc --proxy" is agreed between the account side and the command service. This box ends when it stands as a plan of its own with boxes for both sides, its order and its live proof.
  Accept: `python3 .claude/hooks/stop/worklist.py --plan-boxes "$(ls agent/plans/*passkey-over-proxy.md)"` lists its boxes
  Needs: none
- [ ] OB25 [lead] One touch for adding and setting up a new server in the form of the chat (R12). The shape is decided: the touch covers exactly the steps of this form for this server, in their order, once and for two minutes; a changed value asks again. This box ends when the work has its box in the plan of OB24, with the tests of the design as its control. Depends on: OB24.
  Accept: `python3 .claude/hooks/stop/worklist.py --plan-boxes "$(ls agent/plans/*passkey-over-proxy.md)" | grep -c "one touch"` prints 1 or more
  Needs: none
- [ ] OB26 [lead] The passkey with a command service that a customer runs (R11). The way is decided: the service announces its key sealed, the owner allows it with one touch, and nobody copies anything. The short design is not written. This box ends when it is written, read by a second reader and has its boxes in the plan of OB24, a real service on a test machine as the live proof among them. Depends on: OB24.
  Accept: `python3 .claude/hooks/stop/worklist.py --plan-boxes "$(ls agent/plans/*passkey-over-proxy.md)" | grep -c "own command service"` prints 1 or more
  Needs: none

### Phase 5: open, comes after 5.0.0
- [ ] OB27 [writer, wire] packages/cli/src/services/ai/tools/recipes.ts (new), its place in packages/cli/src/services/serve/ai-chat-tools.ts, and the card in private/account/web/src/components/ai/chat/: the assistant reaches the recipes with one tool. It names a recipe by its id, the page finds the steps and asks as always, and the assistant runs none of them. Control: a made-up turn "a copy to try something" calls the tool with `copyApp`, and an id that is not offered is refused.
  Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/recipes-tool.test.ts`
  Needs: none
- [ ] OB28 [live] HAND-DRILL A copy of an app on a second server, started from the console on the eu bench with two test machines, then again with the second machine switched off.
  Accept: the round log holds the numbers of both runs, the running copy, and the text of the refusal.
  Needs: bench-deploy
- [ ] OB29 [writer] private/account/web/src/lib/goals/set/copy-app-elsewhere.ts: the recipe "Copy an app to a second server" is offered. Depends on: OB28.
  Control: the test of the set counts it among the offered ones. Accept: `cd private/account/web && npx vitest run src/lib/goals/set`
  Needs: none
- [ ] OB30 [writer] The recipe "Back up every night" (its file in private/account/web/src/lib/goals/set/, private/account/web/src/lib/goals/system.ts): two gaps keep it from being offered. The last schedule of a server can be stopped at a terminal only, so a command that the console may run has to do it; and the page does not see whether a schedule of that name exists, which the first command would change.
  Control: a made-up system with such a schedule is asked about it and not changed. Accept: `cd private/account/web && npx vitest run src/lib/goals`
  Needs: none
- [ ] OB31 [writer] private/account/web/src/lib/goals/set/update-on-copy.ts: the recipe "Update on a copy first" is offered. The console can make the copy and switch to it, and has no command for the update between the two; the command comes first.
  Control: a failed update leaves the original as it was and offers to delete the copy. Accept: `cd private/account/web && npx vitest run src/lib/goals src/components/goals`
  Needs: none
- [ ] OB32 [writer] private/account/web/src/lib/goals/set/own-address.ts, private/account/web/src/components/goals/GoalPlace.tsx: the recipe "An own address" is offered. Three gaps: the commands give a domain to a server and all its apps and not to one app; no command takes the domain off again; and the form of a step runs only the first of several commands (note d68a774e.2). Depends on: PLAN-chat-app-installs.md#BP12, OB31.
  Control: a step with three commands and a form runs all three. Accept: `cd private/account/web && npx vitest run src/lib/goals src/components/goals`
  Needs: none
- [ ] OB33 [writer] private/account/ui/src/chat/UserRunCard.tsx, private/account/ui/src/chat/ChatMessageList.tsx, private/account/web/src/components/ai/chat/OwnRunCards.tsx: the last double of the card. The examples on the website and a typed command whose run is not known any more still use a card of their own; both move to the shared look, and the old one goes.
  Control: the test of the chat on the website draws a typed command. Accept: `! grep -rq "UserRunCard" private/account/ui/src private/account/web/src && cd private/account/web && npx vitest run src/components/ai/chat`
  Needs: none
- [ ] OB34 [writer] private/account/web/src/lib/goals/, packages/www/scripts/build-account-onboarding.ts, private/account/web/src/components/console/recipes/RecipesDialog.tsx: two parts of the design that the first version left out. "Save as our recipe" stores the steps that ran as a recipe of the team, with the note that the copy does not adapt to another system; and the list of first steps on the website takes its rows from the same definitions as the recipes. Depends on: OB32.
  Control: a saved recipe holds the commands that ran and no password. Accept: `cd private/account/web && npx vitest run src/components/console/recipes src/lib/goals` and `npx tsx scripts/gates/check-account-onboarding.ts`
  Needs: none

## Order

1. At once and side by side: OB17, OB18 and OB24.
2. With the test machine: OB19, then OB20 and OB21. OB22 needs only the bench and can run beside them. LP-bench is recorded on the same deploy.
3. OB23 follows the catalogue, OB25 and OB26 follow OB24.
4. After 5.0.0: OB27, OB28 with OB29, OB30 and OB33 side by side; then OB31, OB32 and OB34 in this order.
