---
title: "Machines and Clusters"
description: "How many machines a license covers, why a new machine is free for its first 7 days, what happens over the limit, and how clusters are counted."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: en
proofs:
  - id: machine-limits
    ref: packages/shared/src/subscription/machine-rule.ts#machineLimitsOf
    hash: '3fa0c74a0956'
  - id: machine-judgement
    ref: packages/shared/src/subscription/machine-rule.ts#judgeMachines
    hash: '3ccd5199d81e'
  - id: new-work-judgement
    ref: packages/shared/src/subscription/machine-rule.ts#judgeNewWork
    hash: 'c49181966f66'
---

# Machines and Clusters

A license covers up to 5 machines that run the customer's apps, all at the same time. A new machine is free for its first 7 days.

## How a machine is counted

<!-- proof: machine-limits, machine-judgement -->

- A machine counts from the eighth day after its first app license, for as long as it holds a current one.
- As many new machines are possible at once as the plan covers, and never more than 100 unless the order says otherwise. New work on one more is refused, and nothing is created. Restoring the customer's own data works there all the same; with an older `rdc`, update it first.
- A machine is counted by its hardware and system identity. A machine moved to new hardware stays the same machine for 40 days, or 72 hours on a free plan that has never paid. A reinstalled system is a new machine.
- A machine that only stores a pushed copy, never started, does not count.

| Plan | Machines covered | New machines at once |
|---|---|---|
| Free account | 2 | 2 |
| Professional, free for those who qualify | 3 (1 until the approval is complete) | 3 (1) |
| Professional | 5 per license | the same number |
| Business | 5 per license | the same number, at most 100 |
| Enterprise | 5 per license, or the order's number | 100, or the order's number |

## Remove a machine

<!-- proof: new-work-judgement -->

Remove a machine that is no longer used, and its place is free at once. What runs on it keeps running. If it is still in use after 7 days, it comes back by itself with its next renewal or backup, and counts again. An owner or admin can remove a machine and undo that within 24 hours. During its first 7 days, whoever added a machine can remove it too.

## Over the limit

<!-- proof: machine-judgement, new-work-judgement -->

| When | What waits | What goes on |
|---|---|---|
| From the day a machine counts and the plan is full | New work on the extra machines: create, copy, move in, test restore | Running apps, restarts, renewals, backups |
| After 30 days | The same work on all machines | The same, and moving an app onto a covered machine |
| Restoring the customer's own data | Never waits. With an older `rdc`, update it first | Works on every machine |
| Back within the plan | Nothing | Everything, at once |

The extra machines are the ones added last, unless an owner or admin chooses others. The owner gets an email on day 5 of a new machine that will be extra, on the day the plan is exceeded, and 7 and 23 days later. If the count looks wrong, reply to the email: a person checks it, and the 30 days pause.

## Monthly repository license issuances

The portal usage page and `rdc plan status -m <machine>` show the count for the current calendar month (UTC). An app counts once per machine and month. A further license for it there, for example from `rdc plan refresh`, does not count. The machine's own renewals and failed attempts do not count either.

## Clusters

Clustering is part of an Enterprise agreement, from a certified local partner or directly from Rediacc. It is not a self-serve option.

1. **A node is a machine.** The cluster itself is not counted.
2. **Building is free.** A node counts once an app is placed on it, and its first 7 days are free like any machine's.
3. **A cluster fork on existing nodes** adds no machine.
4. **Scaling a cluster down** or destroying it frees the places of its nodes.

Activation counts for clusters are agreed in the order. See [Contact](/en/contact) to start that conversation.

## Related

- [Subscription & Licensing](/en/docs/subscription-licensing)
- [License renewal on machines](/en/docs/subscription-licensing-renewal)
