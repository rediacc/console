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
    hash: 'ff038630292a'
  - id: run-output
    ref: private/account/web/src/components/run-card/RunCardTabs.tsx#RunCardTabs
    hash: 'd880928b836f'
  - id: run-live
    ref: private/account/web/src/pages/console/RunDetail.tsx#LiveRun
    hash: 'b09f067f382b'
  - id: run-again
    ref: private/account/web/src/components/console/RunAgain.tsx#RunAgainActions
    hash: 'bcee7a2a9463'
---

# Portal Run Details

Every stored run has a page at **/account/console/runs/:runId**, reached from the **Run details** link on a row of [Runs](/en/docs/portal-runs). Its title reads "command on machine", with the run id in small type below it.

## Locked config
<!-- proof: run-facts -->

The output of a run is encrypted with the organization's config key. While the config is locked, the page shows only a lock and **Unlock to view this run**, with the unlock prompt. Until the config is unlocked, nothing about the run is read or drawn, because even the command and state would reveal what ran.

## Facts
<!-- proof: run-facts -->

Once unlocked, the page lists:

- **State**, as text and a badge.
- **Run by**, the signed-in user or a teammate.
- **Started**, in the browser's local time.
- **Duration**, or **In progress** while the run is still going.
- **Error code**, for a run that failed.

Below the facts stands the card of the run. The chat and the page of a command show a run with the same card.

## Result and output
<!-- proof: run-output -->

The card has two tabs:

- **Run** shows the steps, with the time of each step that reported one, and the result. A failed run says why, and what it left behind.
- **Output** shows the text as it was printed, at most the last 8 KB. **Copy** takes it to the clipboard, and reads **Copy (partial)** when the output was longer.

The stored output of a command that the assistant ran opens on one press of **Show the output**, since it can hold values that were hidden from the assistant. A run that printed nothing says **No output was recorded.** Output that the current key does not open says **The output could not be opened.**

## A job that goes on
<!-- proof: run-live -->

A detached run that is still in flight follows its job on the machine, and the steps appear in the card as they come. A finished run never asks the executor, so a machine that no longer knows the job cannot turn a stored answer into an error.

## Run again and Run now
<!-- proof: run-again -->

**Run again** types the stored command line into the text box of the assistant and runs nothing, so every normal check still applies when Enter is pressed. Options the secret masking removed are left empty and named under **Enter again**, and options this version no longer has are dropped and named. The button waits until the run has answered, and it is disabled with the reason when the command no longer exists.

**Run now** appears only to the run's author, only for a command that is not destructive and had no masked argument. One click submits the stored arguments and opens the new run's page. A run the assistant started offers **Open the conversation** instead.

## Runs that are not available
<!-- proof: run-facts -->

A run that was purged after 30 days, never existed or belongs to a team the viewer cannot see gets one neutral page: **This run is not available. Runs are kept for 30 days.** with the link **Back to Runs**. The answer is the same for each case, so it reveals nothing about another team's runs. A read that fails for another reason shows a sentence and **Reload**, which only reads again.
