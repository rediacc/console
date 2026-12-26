---
title: "Forensics: rilevamento"
description: "Come la forensics segnala il traffico anomalo, porta un repository alla cattura completa e avvisa proprietari e admin."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: it
sourceHash: "1863590d94209bbb"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Forensics: rilevamento

La sola cattura mostra cosa è successo dopo che qualcuno guarda. Il rilevamento osserva i record man mano che arrivano, così un repository che inizia a spostare dati verso l'esterno viene segnalato mentre accade. Ogni repository è confrontato con la propria storia, mai con una soglia fissa uguale per tutti. Sugli account ospitati da Rediacc, il rilevamento è previsto e non è ancora disponibile.

## Il trigger di picco

A ogni livello di cattura, un trigger sorveglia i byte in uscita al minuto. Quando un minuto supera di dieci volte la media mobile del repository stesso, e supera 50 MiB, il repository passa alla cattura `full` per 24 ore. Il trigger richiede prima 24 ore di osservazione. Un minuto che fa scattare il trigger non entra nella media, così una singola esfiltrazione non può alzare la base di riferimento che dovrebbe individuare la successiva.

Il trigger gira sulla macchina, quindi reagisce subito, anche offline.

## Rilevatori lato server

Il server dell'account esegue propri rilevatori sui record in arrivo, così il rilevamento resiste a una macchina compromessa. Nessun modello linguistico legge i singoli record.

| Rilevatore | Cerca |
|---|---|
| Baseline per ora della settimana | Byte, connessioni, destinazioni, nomi DNS e processi fuori dal ritmo abituale del repository per quell'ora |
| Novità dei flussi | Un flusso diverso dai flussi visti in precedenza |
| Anomalie nei batch | Un batch di flussi che ottiene un punteggio anomalo, con le caratteristiche che hanno determinato il punteggio |
| Prima comparsa | Un processo che apre un file sensibile che non aveva mai aperto |

Ogni segnalazione elenca i motivi che l'hanno prodotta, e la sua spiegazione è costruita a partire da quei motivi.

## Avvisi

Una segnalazione diventa una notifica nel portale e un'email a proprietari, admin e al contatto di sicurezza. Una segnalazione su una macchina offline porta il repository di quella macchina a `full` e viene consegnata quando torna la connettività, con l'orario originale di rilevamento.

## Aggiornamenti dei rilevatori

Ogni aggiornamento dei parametri dei rilevatori arriva come bundle firmato, e un bundle non firmato o più vecchio viene rifiutato. Le installazioni air-gapped ricevono lo stesso bundle firmato con `rdc server bundle`, a meno che non si passi `--no-models`.

## Passi successivi

1. Apri un'indagine sul repository per vedere i flussi segnalati nella timeline.
2. Dichiara un incidente per congelare le prove ([Risposta agli incidenti](/it/docs/incident-response)).

## Correlati

- [Forensics](/it/docs/forensics)
- [Risposta agli incidenti](/it/docs/incident-response)
