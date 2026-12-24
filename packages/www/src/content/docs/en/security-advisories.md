---
title: Security Advisories
description: How security advisories reach a team, how exposure is checked, who approves a fix, and how to control what is received.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: en
---

# Security advisories

Rediacc watches public vulnerability sources, curates the entries that matter and delivers them to each team as a case. A case records whether the team's containers are affected, who is handling it, and which fix was chosen and approved.

## Sources and the curated feed

- **Source records** come from the OSV database and the CISA Known Exploited Vulnerabilities list. A source that cannot be reached is shown as not fetched since a time, never as clean.
- **Curated advisories** are Rediacc's published entries: affected components and versions, an exposure probe, a fix prompt, a severity and a known-exploited flag. They arrive as a signed feed, and each entry's signature is verified before use.

Air-gapped installations import a feed file with `rdc advisory import <file>`.

## Preferences

The **Security advisories** card in settings sets a minimum severity, components to skip and whether to receive broadcasts. A broadcast goes to every team because affectedness is unknown until checked. It reaches the owner and team admins by default, and each user can opt out. Teams with stack labels also receive matching advisories ([Agentic Operations](/en/docs/agentic-operations#stack-labels)).

## The case board

`/account/advisories` lists a team's cases with severity, state, affected repositories and verdicts, who holds the claim, the shared chat, and pending questions.

| Action | Effect |
|---|---|
| **Check now** | Runs the exposure check |
| **Fix with AI** | The consent click that starts the model on the member's own provider |
| **Claim** | Marks the member as working on it; others see the holder and join the chat |
| **Skip with reason**, **Snooze** | Closes the case with a reason, or hides it for 1, 7 or 30 days |

## Exposure check

`rdc advisory check <advisory-id> [<repo-ref>...]` runs the advisory's probe against containers, with no model call, and gives each container a verdict: exposed, vulnerable but unreachable, unaffected, or unknown (never treated as safe). See [Security advisories: checks and fixes](/en/docs/security-advisories-fixes#exposure-check).

## Fix strategies

The [strategies](/en/docs/security-advisories-fixes#strategies) are defined, each with its data loss stated. The question card that offers them is planned and not yet wired in.

## Approvals

Today the assistant works in the case chat as in any other chat: it asks before some steps, and other steps can run without a question ([Assistant Chat](/en/docs/ai-console#assistant-chat)). Planned and not yet wired in: a team admin answers the strategy, the approval scope and every data-loss choice, and the first answer wins and is saved with the answerer's name.

Once that is wired in, one approval covers a single step, every data-safe step of the chosen strategy on one repository, the same strategy on every affected repository, or a standing allowance for the advisory's safe steps on named repositories. An approval is bound to the plan, so a different plan needs its own, and it expires after 24 hours. A step that can lose data is never pre-approved: it asks when it runs and no allowance clears it.

### Approving from an alert

1. Open the alert, which goes to `/account/approve/` with the request.
2. Read the plan, shown before anything is asked.
3. Approve with a passkey bound to that request. Without a passkey, the signed-in session and a step-up check are used.

The same page approves commands raised by the CLI, with a match code. Approve only when it matches the code shown where the command ran. An expired request cannot be approved.

## Curation (root)

`/account/admin/advisories` is the authoring page of the root installation. It lists source records, edits curated advisories, previews them against probe fixtures and publishes or withdraws them. **Draft with AI** uses Rediacc credits. A broadcast flag opens a case for every team.

## Related

- [Security advisories: checks and fixes](/en/docs/security-advisories-fixes)
- [Agentic Operations](/en/docs/agentic-operations)
- [AI agent safety](/en/docs/ai-agents-safety)
