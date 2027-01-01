---
title: Agentic Operations
description: Findings, the team babysitter, automated chats, stack labels and Share feedback in the Rediacc web portal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: en
---

Agentic operations turn problems on a team's machines into work the team can see and act on. Each problem the checks find, such as a stopped container or an overdue backup, opens one shared chat. A security advisory opens a case instead, and its chat starts when a member selects **Fix with AI**. The checks that find problems are deterministic and call no model. A model runs only after a person's click.

## Findings

Every problem is a finding with a source (advisory, health, backup, forensics or feedback), a code, a severity (info, warning, error or critical) and a subject. A finding is open, fixing, fixed, snoozed or dismissed. One that clears marks its chat resolved and keeps it.

Each code maps to a fix class that limits the agent's autonomy:

- **Auto-safe.** Low-risk repairs such as restarting a container or trimming unused images. They run with a team member present and inside an [unattended window](/en/docs/agentic-operations-unattended).
- **Auto-with-backup.** Runs only after a successful snapshot and after a person answers the question card.
- **Operator-only.** The chat prints the exact command and never runs it.

Advisory fixes are never automatic ([Security Advisories](/en/docs/security-advisories)).

The server holds only codes, severities, states and hashed subjects. Repository names, container names and log lines stay in the encrypted chat body, readable only with the config unlocked. A backup failure arrives as a reason code, and its free-text detail is encrypted on the machine.

## Turn on the team babysitter

1. A team admin opens the team settings.
2. Set the check interval: off (the default), 15 minutes, 30 minutes, 1 hour or 4 hours.

Checks run in the browser of one team member who has the console open and unlocked, and nothing runs without such a member. With a 1 hour interval, a container that stopped at 09:10 opens a chat by 10:10. Only one unlocked session runs checks at a time.

## Automated chats

Each new or changed open finding opens or updates one chat, which starts with deterministic text such as the container, the exit code and the last log lines. Automated chats are shared with the team and listed in the **Automated** section of the chat history, above Pinned.

A reply is the consent click that starts the model of the AI provider in use. For an auto-safe fix, **Fix** marks the finding as being fixed for the whole team and opens its chat. The assistant asks the member before some steps, and other steps can run without a question ([Assistant Chat](/en/docs/ai-console#assistant-chat)).

## Stack Labels

Stack labels name the components a repository runs, such as nginx, postgres or php. They route security alerts to the right team. They are stored unencrypted and come from a fixed list of components.

1. Select **Propose labels** on a repository. A short agent conversation reads the compose files, images and running processes. A label needs a running process, an image layer or an installed package as evidence, and each carries one line of it.
2. Approve, edit or reject each label. Nothing is saved before that.
3. Or add and remove components from the list by hand, without the agent.

## Share Feedback

**Share feedback** sits in the composer's plus menu. After an executor crash, a failed turn or a page error, the chat also shows a card offering it, and no model call happens until the card is clicked. The agent asks a few questions, then drafts a report with sensitive details scrubbed. Nothing is sent until the draft is approved.

A line under the chat bar reads "Rediacc uses AI and can make mistakes." and links to this page.

## Related

- [Unattended window and machine key](/en/docs/agentic-operations-unattended)
- [Security Advisories](/en/docs/security-advisories)
- [AI in the Web Portal](/en/docs/ai-console)
