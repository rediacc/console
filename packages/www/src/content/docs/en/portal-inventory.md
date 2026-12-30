---
title: Portal Inventory
description: "See at a glance whether each server is healthy: one status card per machine, and how much backup storage, machines and AI credits are in use."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: en
proofs:
  - id: usage-strip
    ref: private/account/web/src/components/inventory/UsageStrip.tsx#UsageStrip
    hash: 'ed32ee03265b'
  - id: machine-card
    ref: private/account/web/src/components/inventory/MachineCard.tsx#MachineCard
    hash: '7c1e6e8a53a9'
  - id: request-more
    ref: private/account/web/src/components/inventory/RequestMore.tsx#RequestMore
    hash: '4365a7b8058a'
  - id: things-to-do
    ref: private/account/web/src/components/goals/ThingsToDo.tsx#ThingsToDo
    hash: '764fa600ed36'
---

# Portal Inventory

Inventory is the portal home at **/account/dashboard**. It answers two questions at a glance: how much of the plan is in use, and whether each machine is healthy.

## Usage strip
<!-- proof: usage-strip -->

The strip above the cards holds three tiles, in this order:

- **Backup storage** shows the hosted backup space used out of the plan quota. When machines report failed backups in the last 24 hours, the tile adds the count and how many machines answered.
- **Machines** shows the machines that count out of the number the plan covers, and how many are new. A new machine starts to count after 7 days.
- **AI credits** shows the credits left, or `Using your own provider` when the organization runs its own model provider.

Each tile fills in as its own answer arrives, so a slow answer never blocks the others.

## Machine cards
<!-- proof: machine-card -->

Below the strip, each machine of the unlocked config gets one card. An online card shows:

- **Datastore**, **Memory** and **Containers** meters.
- The operating system, vCPU count and uptime.
- The repositories grouped by state: running, mounted or stopped.
- **Backups**, as the number of repositories backed up and verified, the age of the last run, and a warning when a running repository has no backup.
- Chips for certificates and their next expiry, the last storage scrub, and valid licenses.

A machine that does not answer shows an Offline card with a hint to check that it is powered on and reachable. The refresh button on a card re-reads that machine only. **View machine** opens the machine's own page.

The cards need the config to be unlocked. While it is locked, the page shows the locked notice instead. When the plan does not include the web console, the page shows a link to the plan, and when the unlocked config holds no machine it says so.

## The page of a machine or a repository
<!-- proof: things-to-do -->

Both pages begin with how things are. The numbers come from the machine itself, a few seconds after the page opens.

Below stand the things people do most, such as a copy, a backup with a test or a look at the log. This machine or repository is filled in already. Then the page of a machine lists its repositories, and the page of a repository shows its latest runs. The full list of commands opens from one line further down.

**Names without an app** lists repositories that the settings name for a machine and that the machine does not have. **Remove the name** looks on the machine once more and asks before it changes anything.

## Request more
<!-- proof: request-more -->

Each usage tile carries a **Request more** button for organization administrators. It opens a dialog asking for the amount wanted and an optional note. Submitting files the request, and the tile then shows the pending amount in place of the button. Only one request per kind stays open at a time.
