---
title: Time Travel Recovery
description: "Recover data deleted weeks ago from repository snapshots, even after normal backups have rolled past it."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: en
---

> **When Others Lose Data Forever, You Can Travel Back In Time.**

**Note:** This is a **use case example** showing how Rediacc handles this kind of problem. Rediacc is a startup. These are realistic scenarios the product is built for, not completed case studies.

**Crisis Scenario:** A new hire **accidentally deleted** critical rows from your live database 3 weeks ago. Your backup system only keeps 2 weeks of history. With a normal setup, that data is gone.

## The Problem

Mehmet runs the database for a large e-commerce platform. One morning customers start complaining that past order records **are not visible** anymore. He investigates. A newly hired engineer had **accidentally deleted** critical rows from the live database 3 weeks ago, **connecting to the live database instead of the test environment**. The classic mistake. Every DBA has either made it themselves or watched a new hire make it.

**Existing Backup System:**
* Full backups are taken once a week
* **Incremental backups** are recorded daily

**The dilemma:** the deletion happened **before the oldest backup that is still kept**, so the lost data isn't in any backup file. The daily backups hold **only the changes of the last 2 weeks**, so **the deleted rows cannot be recovered**.

## Crisis Impact

Due to lost data:
* The company **cannot process the refund requests** of its customers
* Inconsistencies occur in the payment system
* Complaints spread rapidly on social media

**Results:**
* The customer support team is under **intense pressure**
* The organization's reputation is **rapidly damaged**
* Manual data recovery brings back **only part of the data**

**Additional Challenge:**
* To reduce storage costs, the organization keeps **only the last 2 weeks of backups**
* The deleted data is not in the **recent backups**

## Rediacc Solution

Here's the time-machine setup Mehmet builds with Rediacc:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Snapshots**
* A backup strategy takes a snapshot of the repository every hour, and a retention policy keeps the snapshots for longer than 3 weeks
* These snapshots also cover the moments just before the data was deleted

### 2. **Going Back in Time**
* Mehmet picks a time just before the deletion with `rdc backup restore --at`
* The snapshot from 3 weeks ago is restored under a new name, beside the live database. How long that takes depends on its size

### 3. **Complete Recovery**
* The restored copy still holds the deleted rows. Mehmet copies them back into the live database
* A restore does not bring back the secrets stored in Rediacc. Mehmet sets the ones the copy needs again with `rdc repo secret set`

## Result

* The deleted rows are **back in the live database**
* The live database **kept running** during the restore
* Each hourly snapshot stored **only the data that had changed**
