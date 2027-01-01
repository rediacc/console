---
title: Web Console
description: Run the entire rdc CLI from the browser with forms, resource pickers, approvals and run history
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: en
proofs:
  - id: box-command
    ref: private/account/web/src/components/console/command-line/box-mode.ts#boxModeOf
    hash: '59b6232d0b05'
  - id: recipe-places
    ref: private/account/web/src/components/goals/GoalPlace.tsx#GoalPlace
    hash: 'b1cac064453e'
---

# Web Console

The web console is a browser UI over the `rdc` CLI at `/account/console`. It is generated from the CLI contract, so every command has a form with validation and resource pickers, and new commands appear automatically. Each command that can [run through a proxy](/en/docs/proxy-and-executor#what-can-run-through-a-proxy) also has a Run button.

The console is a paid feature, hidden on the Free plan, and role-gated so an organization admin controls who sees it.

## Unlock the config

The console reads machines, repositories and other resources from the encrypted [config store](/en/docs/config-storage) and decrypts them in the browser.

- **Locked**, the command catalog and every form can be browsed.
- **Unlocked**, commands run and pickers fill from the config. Unlock with an unlock key or the recovery code.

One unlock serves every open tab, and a reload stays unlocked. Secrets appear masked, and one value at a time is revealed for 2 minutes. The config locks on request, on sign-out, or after the idle time the member chooses (5 minutes to 4 hours, 30 minutes by default), capped by the organization. When a team holds several configs, the console opens the team's default. See [Configs per team](/en/docs/config-storage#configs-per-team).

## Run a command

1. Find the command in the catalog or with the command palette (Cmd-K or Ctrl-K).
2. Fill the form. Pickers list machines, repositories, datastores, storages, clusters, cloud providers and backup strategies, and a value typed by hand is accepted too.
3. Click **Run**. Where the command asks first, the question stands on the page below the form ([Approvals](#approvals)). The command and the keys of the config parts that the service opens for it travel to the command service encrypted, and the output streams back. See [what the hosted command service opens, and for how long](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copy the equivalent CLI command line shown on the form into a terminal or script.

A run is shown as a card, with its steps and its result under **Run** and the printed text under **Output**. A long command goes on in the background, and the page can be left. When the config locks meanwhile, the card asks for the unlock and then goes on.

Pickers filter dependently: choosing a machine narrows the repository picker to it, and a ref builder composes `name:tag@machine`. Some pickers run a command live, for example containers on a machine.

Many commands that change the config, such as `config set` or `machine add`, run on the command service too. The service returns the change, and the browser checks and saves it. Commands that cannot run there, such as `config edit`, go to the config editor of the console, where the change is encrypted and pushed. See [Proxy & Executor](/en/docs/proxy-and-executor) for which commands run remotely.

## Type a command
<!-- proof: box-command -->

The text box of the assistant takes commands too, on its own page and in the panel beside every other page. A line that begins with `rdc` runs directly, and no model is asked. Typing `/` opens a menu with the commands and the recipes. See [Commands in the text box](/en/docs/ai-console#commands-in-the-text-box).

## Recipes
<!-- proof: recipe-places -->

A recipe leads through a task one question at a time, for example a first server, a copy of an app, or a backup with a test. Recipes stand above the list of all commands, on **Get started**, in an empty chat and in the menu behind `/`.

1. Choose a recipe. A card says what it does, which commands it runs here, and what stays afterwards.
2. Answer each question with **Yes** or **Not now**. Only what is missing on this system is asked, and each command asks for the approvals that it always needs.
3. At the end the recipe offers to delete what it made, or to keep it.

A recipe goes on when another page is opened. **Not now** ends it and names what was made so far.

## Approvals

A dangerous command changes or deletes data on a machine or repository and needs an approval.

- **Safe mode (default).** The console shows the full command and asks for one tap of the approval key, valid for that command once. A command that destroys something also asks for the name of its target, typed by hand.
- **Dangerously allow.** When the organization enables it, a member turns it on for 15 minutes to 8 hours. A banner shows the end time, and it ends early when the config locks.
- **Not covered.** Grand repositories and whole-repository deletions ask while Dangerously allow is on too, and Dangerously allow does not cover commands that an AI proposes. The AI asks the member before some steps, and other steps can run without a question.

By default the unlock passkey also approves. See [Unlock keys and approval keys](/en/docs/config-storage#unlock-keys-and-approval-keys).

## Add a machine

The command service connects only to machines with a recorded host identity. For a new machine, the console shows the fingerprint, and an admin confirms it once. A changed host key is refused until an admin confirms the new one.

## Navigate

- **Commands** in the menu holds the recipes, one tile for each kind of resource, and every command.
- **Resource pages** list machines, repositories and jobs, with commands attached as actions.
- **[Runs](/en/docs/portal-runs)** keeps the commands of the last 30 days, to review a result and to run a command again.

## Related

- [Config Storage](/en/docs/config-storage)
- [Proxy & Executor](/en/docs/proxy-and-executor)
- [Security Model](/en/docs/security-model)
