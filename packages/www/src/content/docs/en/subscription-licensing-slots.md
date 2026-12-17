---
title: "Machine Slots and Clusters"
description: "How floating licenses claim and release machine slots, how issuance differs from renewal, and how clusters are metered."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: en
---

# Machine Slots and Clusters

Each floating license covers one machine. The account server tracks which machines hold a slot and refuses to add capacity beyond the subscription. The number of licenses per plan is on the [pricing page](/en/pricing).

## How a slot is held

A machine holds a slot while it creates, copies, moves or restores a server, or renews a running server's license, and for 5 hours after. Each of those restarts the 5 hours, and then the slot releases on its own. Between those moments a running server holds no slot, and it keeps running either way. A single slot can therefore cover several machines over a month, as long as they are not all active at once.

The ceiling comes from the subscription, so a negotiated count takes effect as soon as it is set. The Free plan has 1 slot, Professional at no charge for those who qualify has 3, and a paid plan has one slot per floating license.

## Issuance blocks, renewal does not

- **Issuing a new license stops at the ceiling.** With every slot taken, the request fails with `MAX_MACHINES_REACHED` and nothing is provisioned.
- **Renewing an existing license never stops.** A machine renewing while every slot is taken keeps running, and its slot is flagged as over limit. The flag shows in the portal under Settings > Usage > Machine slots and in `rdc plan status`, and it clears when the machine is back inside the limit.

A machine renewing a license it already holds is not new capacity, and refusing it would stop backups on infrastructure that was already paid for.

## Monthly repository license issuances

The portal usage page and `rdc plan status -m <machine>` show the count for the current calendar month (UTC). The count includes first-time issuances and refreshes that return a newly signed license. Failed attempts and unchanged batch entries are not counted.

## Clusters

Clustering is sold through partners as part of an Enterprise agreement. It is not a self-serve option.

1. **A node is a machine.** A cluster has no licensing identity. Each node counts like a standalone machine.
2. **No pooling.** A node claims its own slot the first time a repository is placed on it, with the same 5-hour hold.
3. **Building is free, placing meters.** Creating the cluster, joining nodes and standing up the control plane use no slots. Metering starts when a repository lands on a node.
4. **A cluster fork meters again.** Each repository in a forked cluster gets its own license on first use. Migrating a repository between machines keeps its license.
5. **Renewal stays soft.** A cluster that grew past its count keeps running and reports its over-limit nodes. Adding a node still stops at the ceiling.

Activation counts for clusters are agreed in the order. See [Contact](/en/contact) to start that conversation.

## Related

- [Subscription & Licensing](/en/docs/subscription-licensing)
- [License renewal on machines](/en/docs/subscription-licensing-renewal)
