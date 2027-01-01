---
title: Aggiornamenti senza rischi
description: "Testa gli aggiornamenti dei database senza rischi con fork istantanei, backup pianificati e una promozione."
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: it
sourceHash: "723b6fe2c2aba9e6"
sourceCommit: "b8478c7ce6539c18f938db5312fe5a9b54b45ea7"
---

> **Testa tutto. Nessun rischio. Aggiorna con fiducia.**

Nota importante: Rediacc al momento non ha clienti in produzione. Questo è un esempio di caso d'uso che mostra come l'architettura gestisce questo scenario in pratica, non un caso di studio da una distribuzione reale. Una dimensione del genere richiede un ordine Enterprise che la consenta: senza, un'app può contenere fino a 1 TB.

**Scenario di crisi:** Durante un aggiornamento del database, si è verificato un **errore inatteso** che ha impedito sia il ripristino della versione precedente sia il passaggio a quella nuova. I clienti non riuscivano ad accedere ai sistemi e oltre 5.000 dipendenti non potevano lavorare. L'unica soluzione era un ripristino completo del sistema, che è costato ore di lavoro agli ingegneri mentre l'azienda era offline.

## Il problema

Mehmet gestisce database di produzione che il suo team non può permettersi di portare offline. Oggi sta aggiornando un **database PostgreSQL da 100 TB dalla versione 13 alla 14**. Il suo piano:

1. **Eseguire un backup** → Tuttavia, il backup richiede **diversi giorni** a causa delle dimensioni dei dati
2. **Eseguire l'aggiornamento nel weekend** → I reparti vengono informati di un'interruzione **sabato dalle 01:00 alle 05:00**

## Impatto della crisi

* Si verifica un **errore inatteso** durante l'aggiornamento
* Il database **non riesce né a tornare alla versione precedente né ad avanzare a quella nuova**
* Nemmeno i team di supporto esterni riescono a risolvere il problema

**Impatti:**
* I clienti **non riescono ad accedere ai sistemi di pagamento e agli ordini**
* I dipendenti dell'organizzazione (**oltre 5.000 persone**) non riescono a lavorare
* Inizia la **perdita di reputazione** e le lamentele aumentano

**Soluzione temporanea:**
* L'ultimo backup viene caricato su **un nuovo server** → **Il costo hardware raddoppia**
* I dati di giovedì e venerdì sono **solo nell'ambiente live**, causando perdita di dati
* Vengono creati **due database con versioni diverse** → Le incoerenze aumentano

## Soluzione Rediacc

Ecco cosa cambia con Rediacc:

![Aggiornamenti senza rischi](/img/risk-free-upgrades.svg)

### 1. **Clonazione istantanea**
* Viene creato **un clone del database da 100 TB in pochi secondi**
* I test di aggiornamento vengono eseguiti **senza impatto sul sistema live**

### 2. **Backup pianificati**
* Una [strategia di backup](/it/docs/backup-restore-schedules) oraria conserva un punto di ripristino per ogni ora, e ogni esecuzione carica solo le celle modificate
* Un passaggio fallito della prova viene ripetuto da un fork nuovo; i backup sono i punti di ripristino del sistema live, non un registro di quale passaggio sia fallito

### 3. **Promozione**
* Se l'aggiornamento fallisce sul fork, **l'ambiente live non viene influenzato**
* Se riesce, `rdc repo promote` scambia i dati del fork sotto l'identità del repository live e conserva i vecchi dati come fork di backup, quindi una promozione di quel fork annulla l'operazione
* La promozione ferma entrambi i repository per lo scambio, e le scritture che il sistema live ha ricevuto dopo il fork non sono nei dati promossi, a meno che l'aggiornamento non venga ripetuto sul repository live o le scritture non vengano prima bloccate (`rdc repo freeze`)

## Risultato

**Risparmio di tempo e costi:**
* Una copia completa su cui provare ha richiesto **secondi invece di un backup di più giorni**; il primo backup di 100 TB richiede comunque quanto il caricamento

**Aggiornamento senza rischi:**
* Gli errori sono stati trovati prima sul fork, **prima di toccare il sistema in produzione**

**Fermo breve e pianificato:**
* L'unica interruzione è l'arresto e lo scambio della promozione, invece di una finestra nel fine settimana
