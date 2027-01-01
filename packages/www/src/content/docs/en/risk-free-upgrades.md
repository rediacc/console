---
title: Risk-Free Upgrades
description: Test database upgrades without risk using instant forks, scheduled backups and a promote.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: en
---

> **Test Everything. Risk Nothing. Upgrade With Confidence.**

Quick note: Rediacc has no production customers yet. This is a use case example showing how the architecture handles this scenario in practice, not a case study from a real deployment. Such a size needs an Enterprise order that allows it: without one, an app can hold up to 1 TB.

**Crisis scenario:** During a database upgrade, an **unexpected error** occurred that prevented reverting to the old version or proceeding to the new one. Customers couldn't access systems, and 5000+ employees couldn't work. The only exit was a full system restore, costing hours of engineer time while the business was offline.

## The Problem

Mehmet manages production databases his team can't afford to take offline. Today he's upgrading a **100 TB PostgreSQL database from version 13 to 14**. His plan:

1. **Take a backup** → However, backing up takes **several days** due to data size
2. **Perform the upgrade on the weekend** → Departments are notified of an outage on **Saturday 01:00-05:00**

## Crisis Impact

* An **unexpected error** occurs during the upgrade
* The database **can neither revert to the old version nor proceed to the new version**
* Even external support teams cannot solve the problem

**Impacts:**
* Customers **cannot access payment and order systems**
* Organization employees (**5000+ people**) cannot work
* **Reputation loss** and increasing complaints begin

**Temporary Solution:**
* The last backup is loaded onto **a new server** → **Hardware cost doubles**
* Thursday and Friday data are **only in the live environment**, so data loss occurs
* **Two databases with different versions** are created → Inconsistencies increase

## Rediacc Solution

Here is what changes with Rediacc:

![Risk-Free Upgrades](/img/risk-free-upgrades.svg)

### 1. **Instant Cloning**
* A **clone of the 100 TB database is created within seconds**
* Upgrade tests are performed **without affecting the live system**

### 2. **Scheduled Backups**
* An hourly [backup strategy](/en/docs/backup-restore-schedules) keeps a restore point for every hour, and each run uploads only the cells that changed
* A failed step in the rehearsal is repeated from a fresh fork; the backups are the restore points for the live system, not a record of which step failed

### 3. **Promote**
* If the upgrade fails on the fork, **the live environment is not affected**
* If it succeeds, `rdc repo promote` swaps the fork's data in under the live repository's identity and keeps the old data as a backup fork, so a promote of that fork reverts
* The promote stops both repositories for the swap, and writes the live system took after the fork are not in the promoted data unless the upgrade is repeated on the live repository or writes are frozen first (`rdc repo freeze`)

## Result

**Time and Cost Savings:**
* A full copy to rehearse on took **seconds instead of a multi-day backup**; the first backup of 100 TB still takes as long as the upload

**Risk-Free Upgrade:**
* Errors were found on the fork first, **before the live system was touched**

**Short, Planned Downtime:**
* The only outage is the stop and swap of the promote, instead of a weekend window
