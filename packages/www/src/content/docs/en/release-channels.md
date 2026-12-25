---
title: "Release Channels"
description: "How Edge and Stable differ, and which channel to run."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: en
---

Rediacc ships CLI updates through two channels, **Stable** and **Edge**. Both connect to the same product, so an account, its plan and its limits are identical on either one. The channels differ only in how soon a release reaches an installation.

## Compare the channels

| | Stable | Edge |
|---|---|---|
| **Deploy cadence** | After a 7-day soak on Edge | Every merge to main |
| **Best for** | Production and paid workloads | Early access and evaluation |
| **Trade-off** | Newest features arrive up to 7 days later | Newer, less-tested code |
| **Plans, limits, account and data** | Same | Same |

Edge is the default: the install scripts and `rdc update` use it unless a channel is chosen or already stored in the config. Production and paid workloads select Stable. Critical hotfixes can be released to Stable without waiting for the soak.

## How promotion works

1. Every merge to main is released to Edge immediately.
2. After 7 days on Edge, the release is promoted to Stable.
3. A critical hotfix can go to both channels at once.

Stable therefore trails Edge by at most 7 days, and the soak catches regressions before they reach it.

## One product, two channels

An account lives in its data region (`eu.rediacc.cloud`, `us.rediacc.cloud` or `asia.rediacc.cloud`) whichever channel runs. Switching channels never touches the account, its data or its subscription. See [Data Regions](/en/docs/data-regions).

## Switch channels

The CLI uses the channel chosen at install. Install commands, package manager setup and Docker tags per channel are in [Installation](/en/docs/installation). To switch an installed CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Version policy

The root administrator of a deployment sets the oldest client versions the service accepts at **/account/admin/version-policy**, so a release can be retired without waiting for every installation to update. Each client type (CLI, desktop and web) has its own row.

1. **Add** with the name of the client type, beside **Add policy for:**, opens a new row for a client type that has none.
2. **Edit** sets the **Min Version**, below which the service refuses the client, and the **Warn Version**, below which the client is told to update.
3. **Save**, or **Add** in a new row, records the change with the time and the administrator who made it.

## Related

- [Installation](/en/docs/installation)
- [Data Regions](/en/docs/data-regions)
