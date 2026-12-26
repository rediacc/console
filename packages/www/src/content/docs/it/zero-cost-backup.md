---
title: "Backup che copiano solo ciò che è cambiato"
description: "Esegui ogni giorno il backup di un database di grandi dimensioni e salva solo i dati cambiati dall'ultima esecuzione."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: it
sourceHash: "c81d9aebd85c1470"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Un backup al giorno, copiando solo ciò che è cambiato.**

**Nota:** Questo è un **esempio di caso d'uso** che mostra come Rediacc esegue il backup di un database di grandi dimensioni. Siamo una startup senza clienti paganti, quindi considera questo come uno scenario per cui abbiamo progettato il prodotto, non un caso studio completato. Una dimensione del genere richiede un ordine Enterprise che la consenta: senza, un'app può contenere fino a 1 TB.

## Il Problema

Mehmet gestisce il DevOps in un'azienda di e-commerce. Il team fa ogni giorno una **copia completa** del suo database da 10 TB.

**Dove il vecchio approccio non funziona:**
* Ogni copia completa legge, invia e salva **di nuovo tutti i 10 TB**
* Lo storage si riempie, anche se da un giorno all'altro cambia poco
* Una copia richiede ore e invade l'orario di lavoro

## Impatto della Crisi

* I costi di storage sono diventati **insostenibili** per il budget IT
* Le finestre di backup hanno superato il tempo di manutenzione disponibile
* Le prestazioni del sistema sono degradate durante le operazioni di backup
* Il rischio di perdita di dati è aumentato a causa di backup incompleti

## Soluzione Rediacc

Mehmet ha trovato Rediacc. Con esso:

![Diagramma Backup](/img/backup-optimization.svg)

### Tecnologia di Backup Intelligente
* Ogni backup può essere ripristinato come un **backup completo**, ma fisicamente vengono archiviati **solo i dati modificati**
* Ad esempio, se ci sono **modifiche giornaliere medie di 100 GB** in un database da 10 TB, il sistema **registra solo quei 100 GB**
* Ogni snapshot si **ripristina direttamente**, senza una catena di incrementi. I segreti salvati in Rediacc non tornano con esso e si reimpostano con `rdc repo secret set`

### Vantaggi Principali

**1. Risparmio sui Costi**
* Con **100 GB** di modifiche al giorno, un mese di backup giornalieri aggiunge **circa 3 TB** ai 10 TB iniziali, invece di **300 TB** di copie complete giornaliere

**2. Funziona con Qualsiasi Stack**
* Rediacc esegue il backup dell'intero disco di un repository, quindi funziona con qualsiasi database che vi gira, per esempio **MySQL, PostgreSQL, MongoDB** o SQL Server
* Non è necessario un **know-how separato** per sistemi diversi

**3. Cicli Più Veloci, Meno Hardware**
* I backup successivi caricano solo ciò che è cambiato, quindi richiedono meno tempo del primo
* In questo esempio, ogni backup successivo copia **il 99% di dati in meno** rispetto a una copia completa (100 GB invece di 10 TB)

## Risultato

Con Rediacc, il team:
* Occupa **circa 13 TB** dopo un mese in questo esempio, invece di 300 TB
* Ha standardizzato i processi di backup e ripristino
* Ha soddisfatto tutte le sue esigenze con **un'unica soluzione** per diversi sistemi di database
