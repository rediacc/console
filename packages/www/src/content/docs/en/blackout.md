---
title: Banking Continuity During Blackout
description: Maintain banking operations during power outages with intercontinental data mirroring.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: en
---

> **When The Lights Go Out, Your Business Stays On.**

**Note:** This is a **use case example** demonstrating how Rediacc can solve this problem. As a startup, these scenarios represent potential applications rather than completed case studies.

**Crisis Scenario:** A massive blackout affected Spain and Portugal on April 28, 2025, triggered by a damaged transmission line in France. The power outage brought down critical IT infrastructure, causing major banks and tech companies to lose access to their systems.

## The Problem

The Iberian power grid faced a catastrophic failure cascade:

* A **fire in southwest France** damaged a critical transmission line
* The damage caused **sudden disconnection** of cross-border interconnections
* Spain and Portugal became **electrically isolated** from the European grid

**Impact on Businesses:**
* Data centers across Spain experienced **immediate power loss**
* Backup generators failed to activate in several locations due to control system failures
* Banking systems went offline, preventing transactions across the country

**IT Infrastructure Challenges:**
* **Local backup systems** were ineffective as they were located in the same affected region
* **Emergency recovery procedures** relied on local access to physical servers
* **Business continuity plans** didn't account for nationwide power failure lasting more than 4 hours

## Crisis Impact

The IT service disruption led to:
* **Financial transactions were delayed** across the country
* Critical business data was out of reach for hours
* Major e-commerce platforms experiencing complete shutdown
* Customer service systems failing across multiple industries

## Rediacc Solution

This is how a bank could prepare with a second site on another continent:

![Banking Continuity During Blackout](/img/blackout-continuity.svg)

### 1. **Intercontinental Data Mirroring**
* Copies of the core banking databases go to data centers in the United States **on a schedule**
* Each copy is as old as its last run. Later changes are not in it

### 2. **Seamless Operational Transition**
* When the Spanish servers lose power, the team **starts the copies** on the U.S. servers and points the domain to them
* Customers see an interruption until the copies run and the domain has switched

### 3. **Remote Service Continuation**
* Call centers in unaffected countries could reach the replicated systems and keep supporting customers
* Mobile banking apps would stay functional by connecting to the alternative data centers

## Potential Outcome

**Business Continuity:**
* A bank with a copy in another region can serve customers again while the local power is still out

**Continuity of Service:**
* It could keep processing transactions while institutions without a second region could not

**Financial Protection:**
* It would avoid the transaction-failure losses that accrue for every hour a payment system is down
* Changes made after the last copy stay on the Spanish servers until the power returns

