---
title: Portal Run Details
description: The page of one run, with its state, author, duration, steps and output, and the Run again and Run now buttons.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: en
proofs:
  - id: run-facts
    ref: private/account/web/src/pages/console/RunDetail.tsx#UnlockedRunDetail
    hash: 'c6daa1df979d'
  - id: run-output
    ref: private/account/web/src/pages/console/RunDetail.tsx#OutputBody
    hash: '58ecc41a1ebd'
  - id: run-live
    ref: private/account/web/src/pages/console/RunDetail.tsx#LiveJob
    hash: '6cb3c8c7866f'
  - id: run-again
    ref: private/account/web/src/components/console/RunAgain.tsx#RunAgainActions
    hash: '81a49be8bf01'
---

# Portal Run Details

Every stored run has a page at **/account/console/runs/:runId**, reached from the **Run details** link on a row of [Runs](/en/docs/portal-runs). Its title reads "command on machine", with the run id in small type below it.

## Locked config
<!-- proof: run-facts -->

The output of a run is encrypted with the organization's config key. While the config is locked, the page shows only a lock and **Unlock to view this run**, with the unlock prompt. Nothing about the run is read or drawn until the config is unlocked, because even the command and state would reveal what ran.

## Facts and steps
<!-- proof: run-facts -->

Once unlocked, a card lists:

- **State**, as text and a badge.
- **Run by**, the signed-in user or a teammate.
- **Started**, in the browser's local time.
- **Duration**, or **In progress** while the run is still going.
- **Error code**, for a run that failed.

A run that reported timed steps adds a **Steps** card with the time each step took.

## Output
<!-- proof: run-output -->

The **Output** card shows the last 8 KB of what the run printed. When the output was longer, a line says **Showing the last 8 KB of output**. A run that printed nothing says **No output was recorded.**, and output that cannot be opened with the current key says so in red.

## Live job
<!-- proof: run-live -->

A detached run that is still in flight adds a **Live job** section that follows the job on its machine, with its steps and log. A finished run never asks the executor, so a machine that no longer knows the job cannot turn a stored answer into an error.

## Run again and Run now
<!-- proof: run-again -->

**Run again** types the stored command line into the Terminal and runs nothing, so every normal check still applies when Enter is pressed. Options the secret masking removed are left empty and named under **Enter again**, and options this version no longer has are dropped and named. The button waits until the run has answered, and it is disabled with the reason when the command no longer exists.

**Run now** appears only to the run's author, only for a command that is not destructive and had no masked argument. One click submits the stored arguments and opens the new run's page. A run the assistant started offers **Open the conversation** instead.

## Runs that are not available
<!-- proof: run-facts -->

A run that was purged after 30 days, never existed or belongs to a team the viewer cannot see gets one neutral page: **This run is not available. Runs are kept for 30 days.** with a link back to Runs. The answer is the same for each case, so it reveals nothing about another team's runs. A read that fails for another reason shows a sentence and **Reload**, which only reads again.
