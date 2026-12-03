---
title: Security Advisories
description: How Rediacc security advisories reach a team, how exposure is checked, how fixes are chosen and approved, and how to control what is received.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: en
---

# Security Advisories

Rediacc watches public vulnerability sources, curates the entries that matter and delivers them to each team as a case. A case records whether the team's containers are affected, who is handling it and which fix was chosen and approved.

## Sources and the Curated Feed

Two layers feed the portal:

- **Source records.** The OSV database and the CISA Known Exploited Vulnerabilities list, fetched by every installation. A source that cannot be reached is shown as not fetched since a time, never as clean.
- **Curated advisories.** Rediacc's published entries: affected components and version ranges, an exposure probe, the main fix prompt, a severity, the known-exploited flag and a broadcast flag. They are pulled as a signed feed, and each entry's signature is verified before it is used. An installation that cannot reach the feed still shows source records under the base fix prompt.

An air-gapped installation imports a feed file from the CLI with `rdc advisory import <file>`.

## Preferences

The **Security advisories** card in the settings controls what a user receives:

- A minimum severity.
- Components to skip.
- Whether to receive broadcasts.

A broadcast is an advisory Rediacc sends to every team because affectedness is unknown until checked. The default recipients are the owner and the team admins, and each user can opt out. Teams with stack labels also receive the advisories that match their labels. See [Agentic Operations](/en/docs/agentic-operations#stack-labels).

Browser alerts deliver the notice. The browser shows a system notification even when the tab is closed, for example "Approval needed", and nothing of the repository's data is in the alert. See [Mobile App](/en/docs/mobile-app).

## The Case Board

**/account/advisories** lists a team's cases with severity, the known-exploited flag, state, the affected repositories with their verdicts, who holds the claim, the shared chat, and pending questions and approvals.

A case state is new, checking, not affected, affected, in progress, awaiting approval, fixed, skipped, snoozed or failed.

Actions:

- **Check now** runs the exposure check.
- **Fix with AI** is the consent click that starts the model on the member's provider.
- **Claim** marks the member working on it. The claim lasts 2 hours and renews on each turn. A second member sees who holds it and joins the shared chat.
- **Skip with reason** and **Snooze** for 1, 7 or 30 days.

## Exposure Check

`rdc advisory check <advisory-id> [<repo-ref>...]` runs the advisory's probe against containers, with no model call. A probe reads a binary version, a package version, an image environment value, a configuration match or the exposure of a container through its labels and published ports. A probe carries no free command, only allowlisted binaries and arguments, and its signature is checked before it runs.

Each container gets a verdict:

- **Exposed**: affected and reachable.
- **Vulnerable, unreachable**: affected but not reachable.
- **Unaffected.**
- **Unknown**: shown as unknown, never as safe.

## Fix Strategies

The agent offers the strategies that fit, with the recommended one first, as one question card with an own-answer field. Data loss is stated on each.

| Strategy | What happens | Data loss |
|---|---|---|
| Rehearse on a fork, then apply in place | The fix runs on a fork first, then on the repository after a snapshot. Recommended. | None on success. A rollback to the snapshot loses later writes. |
| In place with a snapshot | Snapshot, apply, verify. For patch-level bumps. | A rollback loses later writes. |
| Fix on a fork, then promote | The fork is promoted, and the old data is kept as a backup fork. | Writes between the fork and the promote are lost. The card states the gap in minutes. |
| Promote with a write freeze | Writes are frozen, a final fork is fixed and promoted, then writes thaw. | None. Downtime equals the freeze. |
| Promote with catch-up | Changes since the fork are merged before the promote. | Possible, because the merge works on files. Off for repositories with database volumes. |
| Blue-green by route switch | Traffic switches to the fixed fork and can switch back instantly. | Writes the fork did not see. |
| Canary | A weighted share of traffic goes to the fixed image first. Cluster repositories only. | None. |
| Backup first | Back up, apply in place, restore on failure. | A restore loses later writes. |
| Mitigate without upgrade | A configuration change removes the trigger. | Availability, not data. |
| Skip, snooze or accept risk | The case state changes with a reason. | None. |

Before a rehearsal fork starts, the agent asks about network egress: registry only, registry plus listed hosts, open internet, or none. It also asks whether to mount the fork's data read-only. The narrowest choice is recommended.

The agent shows the main prompt read-only in the chat as "Prompt from Rediacc, revision N".

## Approvals

Strategy, approval scope, every data-loss choice and skip are answered by a team admin. Other members see "Waiting for a team admin", and every team admin gets a notice and an alert. The first answer wins and is saved with the answerer's name. A third person sees "Answered by" and cannot answer again.

What one approval covers is a second question: this step, every step of the chosen strategy on this repository that cannot lose data, the same strategy on every affected repository of the team, or a standing allowance for the advisory's safe steps on named repositories. An approval is bound to a hash of the plan, so a different plan needs its own approval, and it expires after 24 hours.

A step that can lose data is never covered in advance. Each one asks its own question when it runs, states the gap, and no allowance, grant or unattended window clears it.

### Approving from an alert

An alert opens **/account/approve/** with the request. The page shows the plan before anything is asked. A team admin approves with a passkey whose challenge is bound to that request and plan. Without a passkey, the page falls back to the signed-in session and a step-up check.

The same page approves a command raised by the CLI, an AI chat or an MCP grant. It shows the grand repo, machine, repo, who asked, the device, how long ago it was raised and a match code. Approve only if the code matches the one shown where the command ran. A request is Pending, Approved, Declined, Expired, or Approved and already used, and an expired one can no longer be approved.

## Curation (Root)

**/account/admin/advisories** is the root page of the authoring installation. It lists source records, creates and edits curated advisories, previews them against probe fixtures and publishes or withdraws them. Each publish raises the revision, and a conversation records the revision it started from.

**Draft with AI** uses the Rediacc provider and Rediacc credits. Setting the broadcast flag on an advisory opens a case for every team.
