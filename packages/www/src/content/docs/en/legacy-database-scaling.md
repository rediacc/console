---
title: Legacy Database Scaling
description: "Scale legacy databases without migration by copying the data regularly to other servers and distributing read queries."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: en
---

> **Your Legacy Database Is Holding You Back. Break Free Without Breaking It.**

**Note:** This is a **use case example** demonstrating how Rediacc can solve this problem. Rediacc is a startup, and these scenarios are potential applications, not completed case studies.

**Crisis Scenario:** Despite scaling servers 10 times with Kubernetes, performance only improved 2 times. Customers complained about slow query times, costs increased without satisfactory results, and reputation was at risk.

## The Problem

The organization's services in the cloud environment were **struggling to respond**. As a solution, the software team:
* Performed **horizontal scaling with Kubernetes** and **increased the number of servers 10 times**
* Saw performance improve **only 2 times**

**Bottleneck Detection:**
* It was understood that the source of the problem was a **legacy database that cannot be scaled**
* The database could not work in a distributed manner like in modern architectures

**Dilemma:**
* Migrating to a modern database **could take years** → It required rewriting code, data migration, and testing processes
* Cost and time loss were unacceptable

## Crisis Impact

* Customers are complaining due to **slow query times**
* Server costs are increasing, but **performance is not satisfactory**
* Risk of **reputation loss** increases in a competitive market

## Rediacc Solution

System engineer Yüksel uses the cross-backup feature of Rediacc:

![Legacy DB Scaling](/img/legacy-scaling.svg)

### 1. **Regular Data Copies**
* Changes in the legacy database were transferred to other servers **at 10-15 minute intervals**
* **Only changed data** is transferred, not the whole database

### 2. **Query Distribution**
* Read queries were **distributed to multiple machines**. In a cluster, Rediacc spreads them. On single servers, the app must send them there
* Write operations were kept **in the main database** to ensure consistency

### 3. **Low-Cost Scaling**
* The legacy database was supported with additional servers **without being changed**
* No need for new hardware acquisition → **Cloud servers were rented hourly** for cost optimization

## Result

**Performance Increase:**
* Read queries are spread over several servers, so the main database has fewer to answer
* More servers for read queries can be added when needed

**Cost Control:**
* The legacy system did not have to be rewritten → **Financial resources were preserved**

**Time Gain:**
* Neither a rewrite nor a move to another database is needed
* The copies are up to 15 minutes old. That fits reports and searches, not queries that need the newest data
