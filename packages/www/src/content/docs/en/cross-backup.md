---
title: Cross Backup Strategy
description: "Your backup fails the moment its machine does. Rediacc replicates snapshots to a separate machine so one disk failure doesn't take everything with it."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: en
---

> **When Disaster Strikes, Will Your Data Survive? Keep a Copy on Another Machine.**

**Note:** This is a **use case example** showing how Rediacc can address this problem. These scenarios are potential applications, not completed case studies.

**Crisis Scenario:** A customer call reveals the outage: **disk failure**. The remote backup server's last backup was **3 weeks old**. That's weeks of data, gone.

## The Problem

Keeping the only backup on the same machine as the data it protects is not a strategy. One event can destroy both:
* Hardware failures
* Cyber attacks
* Physical disasters like war, earthquake, fire, flood
* A mistake that wipes the whole machine

**Looking for a Fix:**
* It is decided to back up 20 TB of data to **a remote server**
* However, a full copy with traditional methods takes **2 weeks** and fills the connection

## Crisis Impact

After a customer call:
* It is noticed that **services are not working**
* A **disk failure** is detected
* When checking the remote backup server, it is understood that **the last backup was taken 3 weeks ago**

**Results:**
* Manual disk recovery attempts **fail**
* Due to 3 weeks of data loss, **customer contracts are canceled**
* The organization's **reputation is seriously damaged**

## Rediacc Solution

![Cross Backup Strategy](/img/cross-backup.svg)

### 1. **First Backup**
* The first time 20 TB of data is transferred to a remote server, it takes 2 weeks

### 2. **Hourly Cross Backups**
* Every hour, the copy on the other machine is brought **up to date**, but **only changed data** is transferred

### 3. **Preparation for Disaster Scenarios**
* Data can be backed up even to **intercontinental** servers
* If the main machine crashes, the copy from the last hourly run can be started on the other machine

## Result

**Time Saving:**
* After the first transfer, each run sends **only the changed data**, not the 20 TB again
* A failure can lose the changes since the last run, **up to 1 hour** when the runs finish on time

**Cost Reduction:**
* Each hourly run uses only the bandwidth its changes need

**Business Continuity:**
* If the main server crashes, the copy starts on the second server. How long that takes depends on the application
