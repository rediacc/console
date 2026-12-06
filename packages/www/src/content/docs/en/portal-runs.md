---
title: Portal Runs
description: The Runs history page, with every command run on the organization's machines, the filter chips, the steps bar and the link to each run's details.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: en
proofs:
  - id: run-filters
    ref: private/account/web/src/components/console/runs/RunFilters.tsx#RunFilters
    hash: '0d755a74d93a'
  - id: runs-table
    ref: private/account/web/src/pages/console/Runs.tsx#Runs
    hash: '30e49b2bb2a8'
---

# Portal Runs

Runs is the history of commands at **/account/console/runs**. Every command the organization's executor runs leaves a row, so the page needs no machine to be named. A failed run and a run that finished at once are listed like any other.

## Filter chips
<!-- proof: run-filters -->

Four chips narrow the list. Exactly one is active at a time, and changing it starts the list again from the newest run:

- **Mine** lists the runs the signed-in user started. It is the chip selected on arrival.
- **Team** lists the runs of the user's team.
- **Running** lists the runs that are still in flight.
- **Failed** lists the runs that ended in failure.

The text box above the table filters the loaded rows by command, machine or repository.

## The run list
<!-- proof: runs-table -->

Rows come newest first, 25, 50 or 100 to a page, walked with **Previous** and **Next**. The page does not show a total, because counting every run of the organization would cost more than the list is worth. The current page is read again every few seconds, so a running row keeps up with the executor without a reload.

Each row shows:

- **Command**, the command path, for example a `repo up` run.
- **Machine**, the machine it ran on, empty for a run that named none.
- **State**, as a badge: Running, Detached, Succeeded, Warnings, Failed, Cancelled or Lost. Lost means the executor stopped reporting the run, so its outcome is unknown.
- **Started**, as a relative time.
- **Steps**, a stacked bar for a run that reported timed steps. Opening it lists the steps slowest first.
- **Run details**, a link to the [run's own page](/docs/portal-run-detail).

When no run matches the chip and the text, the table says so instead of showing rows. Runs are kept for 30 days and then purged, so older history is not listed.
