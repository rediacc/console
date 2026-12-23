---
title: Strategia di Backup Incrociato
description: "Il backup fallisce nel momento in cui la macchina si guasta. Rediacc replica gli snapshot su una macchina separata affinché un singolo guasto del disco non comporti la perdita di tutto."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: it
sourceHash: "0ae4e8eea8cdeccd"
sourceCommit: "080291626bc44ee7bc452f029b614dfd5c6ca319"
---

> **In caso di disastro, i tuoi dati sopravvivranno? Tieni una copia su un'altra macchina.**

**Nota:** Questo è un **esempio d'uso** che dimostra come Rediacc può risolvere questo problema. Questi scenari rappresentano applicazioni potenziali, non casi di studio completati.

**Scenario di crisi:** Una chiamata di un cliente rivela l'interruzione del servizio: **guasto al disco**. L'ultimo backup del server di backup remoto risaliva a **3 settimane prima**. Tre settimane di dati, persi.

## Il Problema

Mantenere il backup solo sulla stessa macchina dei dati che protegge non è una strategia. Ecco cosa conferma questo fallimento:
* Guasti hardware
* Attacchi informatici
* Disastri fisici come guerra, terremoto, incendio, alluvione
* Protezione insufficiente contro la perdita di dati

**Ricerca di una Soluzione:**
* Si decide di eseguire il backup di 20 TB di dati su **un server remoto**
* Tuttavia, una copia completa con i metodi tradizionali richiede **2 settimane** e satura la connessione

## Impatto della Crisi

Dopo una chiamata di un cliente:
* Si nota che **i servizi non funzionano**
* Viene rilevato un **guasto al disco**
* Controllando il server di backup remoto, si scopre che **l'ultimo backup risale a 3 settimane fa**

**Risultati:**
* I tentativi manuali di recupero del disco **falliscono**
* A causa di 3 settimane di perdita di dati, **i contratti con i clienti vengono cancellati**
* La **reputazione dell'organizzazione viene seriamente danneggiata**

## Soluzione Rediacc

![Cross Backup Strategy](/img/cross-backup.svg)

### 1. **Primo Backup**
* La prima volta che 20 TB di dati vengono trasferiti su un server remoto, ci vogliono 2 settimane

### 2. **Backup Intercontinentali Orari**
* Ogni ora viene creata la percezione di un backup completo, ma vengono trasferiti **solo i dati modificati**

### 3. **Preparazione per Scenari di Disastro**
* I dati possono essere sottoposti a backup anche su server **intercontinentali**
* Se la macchina principale si guasta, la copia dell'ultima esecuzione oraria può essere avviata sull'altra macchina

## Risultato

**Risparmio di Tempo:**
* Dopo il primo trasferimento, ogni esecuzione invia **solo i dati modificati**, non di nuovo i 20 TB
* Un guasto può far perdere le modifiche dall'ultima esecuzione, **fino a 1 ora** se le esecuzioni finiscono in tempo

**Ottimizzazione dei Costi:**
* Ogni esecuzione oraria usa solo la banda necessaria alle sue modifiche

**Continuità Aziendale Ininterrotta:**
* Se il server principale si guasta, la copia si avvia sul secondo server. Il tempo dipende dall'applicazione
