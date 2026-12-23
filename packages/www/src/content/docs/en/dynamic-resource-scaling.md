---
title: Dynamic Resource Scaling
description: Build cloud architecture with limitless flexibility for AI training and dynamic workloads.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: en
---

> **Is Your Cloud Architecture Rigid? Build With Limitless Flexibility.**

**Note:** This is a **use case example** demonstrating how Rediacc can solve this problem. As a startup, these scenarios represent potential applications rather than completed case studies.

**Crisis Scenario:** AI training times **extended 2-3 times**, causing project delays. Engineers experienced significant productivity loss while waiting for resources, threatening the organization's competitive advantage.

## The Problem

The organization's software engineers are experiencing performance issues with **on-premise** servers used for **AI model training**:
* During **office hours** (08:00-17:00), server requests reach 99% capacity
* Training requiring high processing power causes the hardware to **be insufficient**

**Search for Solution:**
* Server upgrade cost is **not considered suitable** due to **6-7 hours of daily use**
* Although cloud migration is considered, **data transfer cost** and **synchronization difficulties** are obstacles

## Crisis Impact

* AI training times **extend 2-3 times**, projects are delayed
* Engineers experience **productivity loss** while waiting for resources
* The organization faces the risk of **gradually losing its competitive advantage**

## Rediacc Solution

System engineer Yüksel develops **a hybrid model** with Rediacc:

![Hybrid Cloud Scaling](/img/hybrid-cloud-scaling.svg)

### 1. **Instant Cloud Migration**
* During office hours, on-premise services are cloned to the cloud **with all data and configurations**

### 2. **Dynamic Scaling**
* Servers in the cloud environment are rented **as much as needed for AI training**
* Processing power grows with the number of servers rented

### 3. **Night Synchronization**
* At the end of the workday, the team **pulls the cloud copy back** to the on-premise environment
* Engineers working at night continue their operations with **up-to-date data**

## Result

**Cost Advantage:**
* Cloud servers are rented **by the hour**, only while they are needed
* The need to upgrade on-premise servers **was eliminated**

**Performance Increase:**
* Training runs on rented servers and no longer waits for the on-premise ones
* Engineers no longer wait for a free server during office hours

**Flexible Working:**
* The pulled copy replaces the on-premise one, so work happens on **one side at a time**
* The night shift works with **the state of the last pull**
