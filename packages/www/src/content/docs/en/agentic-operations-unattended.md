---
title: Unattended Window and Machine Key
description: "Let the agent keep working overnight while nobody is there: a window of 8, 12 or 24 hours or a machine key, and the risks of each."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: en
---

By default nothing happens on a team's machines while no one is present. A team admin can allow the agent to keep working unattended for a fixed window, and an organization owner can instead opt in to a machine key, which works for at most 30 days. Both apply only to auto-safe fixes ([Agentic Operations](/en/docs/agentic-operations#findings)).

## Open a window

1. At unlock, a team admin ticks **Let the agent work while no one is here**.
2. Pick 8, 12 or 24 hours.
3. Read the warning below and tick its checkbox. It starts unticked, and the window opens only after it is ticked. The acceptance is recorded with the text version, the time, the user and the organization. A new text version asks again before the next use.

During the window:

- The executor opens the approved machines and repositories, the SSH key and the settings of the config in its working memory ([details](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). The approval lies sealed on the account server until it expires.
- It runs the checks on the team interval and applies auto-safe fixes only.
- Every other fix and every choice that could lose data waits as a question card in the automated chat, and the team admins get a notice and an alert.
- The executor reports every 2 minutes. A window silent for 10 minutes is marked stopped, an agent-stopped finding opens, and the admin who opened it and the team admins are alerted.

## End of the window

The executor starts no new work and asks the admin who opened the window to choose one of two answers. **Continue until the current task completes (at most 2 hours)** lets the running task go on until it is done, at the latest until the approval expires, then removes the container. **Remove the container now** removes it at once. When the work has ended, the executor drops the opened parts of the config. The agent's chat history is kept.

## Risks

While no one watches, the agent can stop a service, delete data that a fix touches or apply a wrong change. Rediacc uses AI, and AI can make mistakes. The Rediacc Terms apply to everything the agent does in a window.

Data-loss steps are never covered by a window, an allowance or a grant. Each asks its own question when it runs. The mode stays off for every installation until the consent text in force is marked reviewed by Rediacc, and the option is disabled with that reason until then.

## The machine key

An organization owner can opt in to a key that a machine holds, for unattended checks with no window. It opens the approved machines and repositories, the SSH key and the settings of the config, and it does not hold the organization key. It has the same auto-safe limit and the same review gate.

The danger text is stricter: until it is revoked or expires (after at most 30 days), the key on the machine can open the approved machines and repositories with their secrets. Acceptance is recorded separately, and the key is listed with a **Revoke** button. A stolen key is a breach, and the owner is told through the breach notice. Enable it only on a machine that is physically and administratively trusted.

## Related

- [Agentic Operations](/en/docs/agentic-operations)
- [Security Advisories](/en/docs/security-advisories)
- [Security model](/en/docs/security-model)
