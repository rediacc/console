---
sourceHash: "2655892f756dd63a"
title: Scalabilità dei Database Legacy
description: "Scala i database legacy senza migrazione: copia regolarmente i dati su altri server e distribuisci le query di lettura."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: it
---

> **Il Tuo Database Legacy Ti Sta Frenando. Liberati Senza Romperlo.**

**Nota:** Questo è un **esempio d'uso** che dimostra come Rediacc può risolvere questo problema. Rediacc è una startup, e questi scenari sono applicazioni potenziali, non casi studio completati.

**Scenario di crisi:** Nonostante la scalabilità dei server di 10 volte con Kubernetes, le prestazioni sono migliorate solo di 2 volte. I clienti si lamentavano dei tempi di query lenti, i costi aumentavano senza risultati soddisfacenti e la reputazione era a rischio.

## Il Problema

I servizi dell'organizzazione nell'ambiente cloud **faticavano a rispondere**. Come soluzione, il team software:
* Ha eseguito la **scalabilità orizzontale con Kubernetes** e **ha aumentato il numero di server di 10 volte**
* Ha visto le prestazioni migliorare **solo di 2 volte**

**Individuazione del Collo di Bottiglia:**
* Si è capito che la fonte del problema era un **database legacy che non può essere scalato**
* Il database non riusciva a funzionare in modo distribuito come nelle architetture moderne

**Il Dilemma:**
* La migrazione a un database moderno **potrebbe richiedere anni** - Richiedeva la riscrittura del codice, la migrazione dei dati e i processi di test
* La perdita di costi e tempo era inaccettabile

## Impatto della Crisi

* I clienti si lamentano a causa dei **tempi di query lenti**
* I costi dei server aumentano, ma le **prestazioni non sono soddisfacenti**
* Il rischio di **perdita di reputazione** aumenta in un mercato competitivo

## Soluzione Rediacc

L'ingegnere di sistema Yüksel usa la funzionalità di cross-backup di Rediacc:

![Scalabilità DB Legacy](/img/legacy-scaling.svg)

### 1. **Copie Regolari dei Dati**
* Le modifiche nel database legacy venivano trasferite ad altri server **a intervalli di 10-15 minuti**
* **Solo i dati modificati** vengono trasferiti, non l'intero database

### 2. **Distribuzione delle Query**
* Le query di lettura venivano **distribuite a più macchine**. In un cluster le distribuisce Rediacc. Su server singoli, deve essere l'app a inviarle lì
* Le operazioni di scrittura venivano mantenute **nel database principale** per garantire la coerenza

### 3. **Scalabilità a Basso Costo**
* Il database legacy è stato supportato con server aggiuntivi **senza essere modificato**
* Nessuna necessità di acquistare nuovo hardware - **I server cloud venivano noleggiati su base oraria** per l'ottimizzazione dei costi

## Risultato

**Aumento delle Prestazioni:**
* Le query di lettura sono distribuite su più server, quindi il database principale ne gestisce meno
* Si possono aggiungere altri server per le query di lettura quando serve

**Controllo dei Costi:**
* Non è stato necessario riscrivere il sistema legacy - **Le risorse finanziarie sono state preservate**

**Guadagno di Tempo:**
* Non servono né una riscrittura né il passaggio a un altro database
* Le copie hanno fino a 15 minuti di ritardo. Vanno bene per report e ricerche, non per query che richiedono i dati più recenti
