---
sourceHash: "f82c6ac1acdcbd91"
sourceCommit: "b8e332b73573133a282b5c508bc049af1fbeb581"
title: Continuità Bancaria Durante un Blackout
description: Mantieni le operazioni bancarie durante le interruzioni di corrente con il mirroring intercontinentale dei dati.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: it
---

> **Quando Le Luci Si Spengono, La Tua Azienda Rimane Operativa.**

**Nota:** Questo è un **esempio d'uso** che dimostra come Rediacc può risolvere questo problema. In quanto startup, questi scenari rappresentano applicazioni potenziali piuttosto che casi di studio completati.

**Scenario di crisi:** Un massiccio blackout ha colpito Spagna e Portogallo il 28 aprile 2025, innescato da una linea di trasmissione danneggiata in Francia. L'interruzione di corrente ha abbattuto l'infrastruttura IT critica, causando la perdita di accesso ai sistemi da parte di grandi banche e aziende tecnologiche.

## Il Problema

La rete elettrica iberica ha subito un guasto a cascata catastrofico:

* Un **incendio nel sudovest della Francia** ha danneggiato una linea di trasmissione critica
* Il danno ha causato la **disconnessione improvvisa** delle interconnessioni transfrontaliere
* Spagna e Portogallo sono diventate **elettricamente isolate** dalla rete europea

**Impatto sulle Aziende:**
* I data center in tutta la Spagna hanno subito una **perdita immediata di corrente**
* I generatori di backup non sono riusciti ad attivarsi in diverse sedi a causa di guasti ai sistemi di controllo
* I sistemi bancari sono andati offline, impedendo le transazioni in tutto il paese

**Sfide dell'Infrastruttura IT:**
* I **sistemi di backup locali** si sono rivelati inefficaci poiché si trovavano nella stessa area colpita
* Le **procedure di ripristino di emergenza** si affidavano all'accesso locale ai server fisici
* I **piani di continuità aziendale** non tenevano conto di un'interruzione di corrente a livello nazionale che durasse più di 4 ore

## Impatto della Crisi

L'interruzione del servizio IT ha portato a:
* **Le transazioni finanziarie hanno subito ritardi** in tutto il paese
* I dati aziendali critici sono rimasti irraggiungibili per ore
* Principali piattaforme di e-commerce in completa interruzione
* Sistemi di assistenza clienti in fallimento in numerosi settori

## Soluzione Rediacc

Ecco come una banca potrebbe prepararsi con una seconda sede in un altro continente:

![Banking Continuity During Blackout](/img/blackout-continuity.svg)

### 1. **Mirroring Intercontinentale dei Dati**
* Copie dei database bancari centrali vanno a data center negli Stati Uniti **secondo un calendario**
* Ogni copia risale alla sua ultima esecuzione. Le modifiche successive non ci sono

### 2. **Transizione Operativa Fluida**
* Quando i server spagnoli restano senza corrente, il team **avvia le copie** sui server statunitensi e vi punta il dominio
* I clienti vedono un'interruzione finché le copie non funzionano e il dominio non è passato

### 3. **Continuazione del Servizio da Remoto**
* I call center in paesi non colpiti potrebbero raggiungere i sistemi replicati e continuare ad assistere i clienti
* Le app di mobile banking resterebbero funzionali collegandosi a data center alternativi

## Risultato Potenziale

**Continuità Aziendale:**
* Una banca con una copia in un'altra regione può tornare a servire i clienti mentre in loco manca ancora la corrente

**Continuità del Servizio:**
* Potrebbe continuare a elaborare transazioni laddove gli istituti privi di una seconda regione non ne sarebbero in grado

**Protezione Finanziaria:**
* Eviterebbe le perdite dovute a transazioni fallite che si accumulano per ogni ora in cui un sistema di pagamento resta fermo
* Le modifiche fatte dopo l'ultima copia restano sui server spagnoli finché non torna la corrente
