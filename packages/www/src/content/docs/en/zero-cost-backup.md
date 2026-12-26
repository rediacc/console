---
title: "Backups That Copy Only What Changed"
description: "Back up a large database every day and store only the data that changed since the last run."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: en
---

> **Back Up Every Day, Copy Only What Changed.**

**Note:** This is a **use case example** showing how Rediacc backs up a large database. We're a startup with no paying customers yet, so treat this as a scenario we've designed the product for, not a finished case study. Such a size needs an Enterprise order that allows it: without one, an app can hold up to 1 TB.

## The Problem

Mehmet runs DevOps at an e-commerce company. The team takes a **full copy** of its 10 TB database every day.

**Where the old approach breaks down:**
* Every full copy reads, sends and stores **all 10 TB again**
* The storage fills up, although little changes from one day to the next
* A copy takes hours and runs into working time

## Crisis Impact

* Storage costs became **unsustainable** for the IT budget
* Backup windows exceeded available maintenance time
* System performance degraded during backup operations
* Risk of data loss increased due to incomplete backups

## Rediacc Solution

Mehmet found Rediacc. With it:

![Backup Diagram](/img/backup-optimization.svg)

### Smart Backup Technology
* Every backup can be restored like a **full backup**, but only **changed data** is physically stored
* For example, if there are **average daily changes of 100 GB** in a 10 TB database, the system **records only those 100 GB**
* Every snapshot **restores directly**, without a chain of increments. Secrets stored in Rediacc do not come back with it and are set again with `rdc repo secret set`

### Key Advantages

**1. Cost Savings**
* With **100 GB** of daily changes, a month of daily backups adds **about 3 TB** to the first 10 TB, instead of **300 TB** of daily full copies

**2. Works With Any Stack**
* Rediacc backs up the whole disk of a repository, so it works with any database that runs there, for example **MySQL, PostgreSQL, MongoDB** or SQL Server
* No need for **separate know-how** for different systems

**3. Faster Cycles, Less Hardware**
* Later backups upload only what changed, so they take less time than the first
* In this example, each later backup copies **99% less data** than a full copy (100 GB instead of 10 TB)

## Result

With Rediacc, the team:
* Stores **about 13 TB** after a month in this example, instead of 300 TB
* Standardized backup and restore processes
* Met all its needs with **a single solution** for different database systems
