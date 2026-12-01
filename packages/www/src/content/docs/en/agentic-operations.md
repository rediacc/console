---
title: Agentic Operations
description: Findings, the team babysitter, automated chats, the unattended window and machine key with their risks, stack labels and Share feedback in the Rediacc web portal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: en
---

# Agentic Operations

Agentic operations turn problems on a team's machines into work the team can see and act on: a stopped service, a crash-looping container, a failed backup, an exposed component or a broken agent each open one shared chat. The checks that find them are deterministic and call no model. A model runs only after a person's click.

## Findings

Every problem is a finding with a source, a code, a severity and a subject. The sources are advisory, health, backup, forensics and feedback. Severity is one of info, warning, error and critical.

Each code maps to a fix class that decides how much autonomy the agent has:

- **Auto-safe.** Low-risk repairs such as restarting a container or trimming unused images. These can run with a team member present and inside an unattended window.
- **Auto-with-backup.** Runs only after a successful snapshot and only after a person answers the question card.
- **Operator-only.** The chat prints the exact command and never runs it.

Every advisory fix strategy sits outside the automatic classes and is always asked. See [Security Advisories](/en/docs/security-advisories).

The server holds codes, severities, states and hashed subjects, so counts and chat lists survive a reload, another member's device and a lapsed unlock. Repository names, container names, log lines and every other detail stay in the encrypted chat body and are readable only after the config is unlocked.

A finding is open, fixing, fixed, snoozed or dismissed. A finding that clears updates its chat to resolved and keeps it.

Backup failures arrive as a reason code from a fixed list, for example store unreachable, authentication failed, quota exceeded, snapshot failed or timeout. The free-text detail is encrypted on the machine to the config's public key and never leaves it in clear.

## The Team Babysitter

A team admin sets the check interval in the team settings: off, every 15 minutes, 30 minutes, 1 hour or 4 hours. The default is off.

Checks run in the browser of one team member who has the console open and unlocked. Without such a member, nothing runs. With a 1 hour interval, a container that stopped at 09:10 opens a chat by 10:10.

Each team has one check lease. An unlocked session claims it, renews it every minute and releases it on lock or close. A second member's session sees the lease and stays idle, so a check never runs twice. If the holder closes the tab, the lease expires and another unlocked session takes over.

A run reads machine health, repository health, the forensics of failing containers and the team's backup status, maps each result to a finding and posts only codes, severities and hashed subjects to the server.

## Automated Chats

Each new or changed open finding opens or updates exactly one automated chat. The chat starts with deterministic text built from the finding, for example the container, its repository, the exit code and the last log lines.

Automated chats are shared with the whole team and listed in the **Automated** section of the chat history, above Pinned, with the severity and state of each. Any member can open one and prompt it.

A reply is the consent click that starts the model on that member's own AI provider. An auto-safe fix appears as a one-click action. Any other fix goes through the question card, and a card marked for the approver is answered by a team admin. See [Approvals](/en/docs/security-advisories#approvals).

A claim marks the member working on a finding, so a second member sees who is on it and joins the same chat instead of starting another.

## The Unattended Window

By default nothing happens while no one is present. A team admin can allow the agent to keep working for a fixed window.

At unlock the admin ticks **Let the agent work while no one is here** and picks 8, 12 or 24 hours. The danger checkbox must be ticked first. The checkbox starts unticked, and the acceptance is recorded with the text version, the time, the user and the organization. A new text version asks again before the next use.

During the window:

- The executor keeps the config key in memory only, never on disk, until the window ends.
- It runs the checks on the team interval and applies auto-safe fixes only.
- Every other fix, every advisory strategy and every choice that could lose data waits as a question card in the automated chat, and the team admins get a notice and an alert.
- The executor sends a heartbeat every 2 minutes. A window with no heartbeat for 10 minutes is marked stopped, an agent-stopped finding opens, and the admin who opened it plus the team admins are alerted.

At the end of the window the executor starts no new work and asks the admin who opened it: continue until the current task completes, or remove the container now. Continue lets the running task finish for at most 2 hours and then removes the container. Either way the key is dropped and the agent's chat history is kept.

### Risks

While no one watches, the agent can stop a service, delete data a fix touches or apply a wrong change. Rediacc uses AI, and AI can make mistakes. The Rediacc Terms apply to everything the agent does in a window.

The mode stays off for every installation until the consent text in force is marked reviewed by Rediacc. Until then the option is disabled with that reason.

Data-loss steps are never covered by a window, an allowance or a grant. Each one asks its own question when it runs.

## The Permanent Machine Key

An organization owner can instead opt in to a machine-held key that unlocks a copy of the organization key for unattended checks with no window. It carries the same auto-safe limit and the same review gate.

Its danger text is stricter: the key on the machine can read every config of the organization until it is revoked. Acceptance is recorded separately, the key is listed with a Revoke button, and a stolen key is a breach the owner is told about through the existing breach notice. Enable it only on a machine that is physically and administratively trusted.

## Stack Labels

Stack labels name the components a repository runs, for example nginx, postgres or php. They tell Rediacc which security alerts concern the repository, so an urgent fix reaches the right team first and the agent starts from the right component. They are stored unencrypted.

Labels come from a fixed list of components that advisories use. Two ways to set them:

- **Propose labels.** A click on a repository starts a short agent conversation that reads the compose files, images, running processes and package managers. A document that only mentions a technology is not evidence: a label needs a running process, an image layer or an installed package. Each proposed label carries one line of evidence.
- **Pick manually.** Any component on the list can be added or removed without the agent.

The proposal is shown before anything is saved. Each label is approved, edited or rejected.

## Share Feedback

**Share feedback** sits in the composer's plus menu with its own icon. When an executor crashes, a turn fails or a page error occurs, the chat shows a small card asking whether to share feedback. No model call happens until the card is clicked.

The agent interviews the user through question cards: what was expected, what went wrong and how it could be better. It then drafts a report with sensitive details scrubbed. The draft can be edited, and nothing is sent to Rediacc until it is approved. A conversation that held a real failure always produces a draft that names the failure.

## The AI Note

A line under the chat bar reads "Rediacc uses AI and can make mistakes." and links to this page.
