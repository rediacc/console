---
title: "Subscription & Licensing"
description: "How plans, machine slots and repository licenses fit together, and how to check and refresh licensing from the CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: en
---

# Subscription & Licensing

Licensing decides how many machines a subscription covers and whether a repository may be created, resized or backed up. Three parts cooperate. The account server signs licenses and tracks usage. `rdc` on the workstation requests licenses and installs them on machines over SSH. The Renet Agent on each machine validates the installed license locally, without calling the account server.

## Two kinds of limit

- **Floating licenses** count machines. Each machine holds a slot while it is in use. See [Machine slots and clusters](/en/docs/subscription-licensing-slots).
- **Repository licenses** are signed files that authorize one repository on one machine. They carry the plan limits and an expiry. See [What each operation needs](/en/docs/subscription-licensing-operations).

Plan limits (machines per plan, repository size, monthly issuances, users, repositories, CPUs, hosted backup storage and prices) are listed on the [pricing page](/en/pricing). That page is the single source for those numbers.

## How a repository command is licensed

1. Sign in with `rdc auth login`.
2. Run a repository command such as `rdc repo create` or `rdc repo up`.
3. If the required license is missing or expired, `rdc` requests a new one from the account server.
4. `rdc` writes the signed license to the machine, which validates it locally before the operation continues.

A first licensed operation that finds no license starts an authorization handoff in an interactive terminal: the CLI prints a URL, tries to open the browser and retries once after approval. Non-interactive environments never wait for a browser. They need a scoped token instead:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Setting `REDIACC_TOKEN` and `REDIACC_ACCOUNT_SERVER` in the environment works as well. Scope the token to the operations the automation needs. See [rdc vs renet](/en/docs/rdc-vs-renet) for the workstation and server split.

## Trial and the Community fallback

New signups start a 14-day free trial on Professional or Business. A credit card is collected at signup, and the first charge lands only when the trial ends, so cancelling before then costs nothing. One trial is available per customer.

Community (shown as Registered, free) is the standing floor and is not offered as a signup choice. An account lands there when a subscription ends: a cancelled trial, a cancelled paid plan or a failed payment. Accounts created before the trial model keep their Community access. Running repositories keep working after a subscription ends. See [What each operation needs](/en/docs/subscription-licensing-operations) for what stops and when.

Accounts on the Edge channel run on Community with doubled limits and cannot buy paid plans. See [Release Channels](/en/docs/release-channels).

## Check and refresh licenses

Show subscription status, or the status of one machine:

```bash
rdc plan status
rdc plan status -m <machine>
```

Refresh one repository's license on a machine:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

The `--repo` ref must resolve in the local `rdc` config. A repository found on the machine but missing from the config is reported as a failure. For installed-license details, including renewal state, run `rdc machine status <machine> --licenses`.

## Evaluation licenses

The Trials tab of the account settings (**/account/eval-licenses**) lists evaluation licenses issued to the organization, usually by a Rediacc partner running a proof of concept. Each row shows the edition, issue date, expiry with days remaining and status. **Download** saves the license file of an active evaluation and is disabled after expiry. Expiry is a hard stop. Email alerts follow the evaluation expiry preference in [Portal Notices and Email Notifications](/en/docs/portal-notifications).

## Related

- [Machine slots and clusters](/en/docs/subscription-licensing-slots)
- [What each operation needs](/en/docs/subscription-licensing-operations)
- [License renewal on machines](/en/docs/subscription-licensing-renewal)
- [License Chain & Delegation](/en/docs/license-chain)
- [On-Premise Installation](/en/docs/on-premise)
