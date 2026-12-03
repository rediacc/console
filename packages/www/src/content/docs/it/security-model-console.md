---
title: "Modello di sicurezza: console, macchine e browser"
description: "Come il servizio di comando, i pass delle macchine e il browser proteggono i segreti, e cosa nessun progetto può impedire."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: it
sourceHash: "af1132aef1930d98"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Modello di sicurezza: console, macchine e browser

Questa pagina tratta cosa protegge un comando eseguito dalla console web, come le persone raggiungono le macchine e cosa custodisce il browser. Il modello più ampio è in [Modello di sicurezza](/it/docs/security-model).

## Il servizio di comando

Il servizio di comando esegue i comandi per la [console web](/it/docs/web-console) ([Proxy ed executor](/it/docs/proxy-and-executor)).

- Il browser verifica la chiave firmata del servizio, fissata nell'app web e nella CLI, prima di sigillare qualsiasi cosa per esso.
- Ciò che il browser sigilla è legato alla sessione, all'organizzazione e alla destinazione.
- Le sessioni terminano dopo 30 minuti di inattività e al massimo dopo 8 ore.
- Ogni comando e il suo output sono sigillati da un capo all'altro. Il servizio riceve solo ciò che serve a ogni comando, e il lavoro senza presidio riceve solo le macchine e i repository approvati per esso.
- Una macchina senza identità host registrata viene rifiutata finché un admin non la registra una volta: scansione, poi conferma.

Il servizio ospitato vede solo ciò che serve a un comando, per pochi minuti. Un servizio self-hosted e la CLI girano sugli host dell'organizzazione, quindi nessun sistema Rediacc vede il segreto.

## Accesso alle macchine

Le persone raggiungono le macchine con pass di macchina di breve durata: certificati SSH validi circa 8 ore, emessi sotto un'autorità che gli admin detengono. Un membro rimosso perde l'accesso alle macchine alla scadenza del pass, oppure subito tramite l'interruzione di emergenza.

## Nel browser

- La chiave dell'organizzazione resta all'interno di un solo worker in background e non può essere esportata.
- Le pagine mostrano i segreti mascherati e rivelano un solo valore alla volta, per 2 minuti.
- Una content security policy rigorosa consente script solo dall'origine propria dell'app web.

## Cosa nessun progetto può impedire

- Gli strumenti per sviluppatori sul browser sbloccato di una persona.
- Uno script in esecuzione nella pagina mentre è sbloccata.
- Un'app web malevola servita da un server non attendibile.
- Le estensioni del browser con accesso alla pagina.

## Correlati

- [Modello di sicurezza](/it/docs/security-model)
- [Console web](/it/docs/web-console)
- [Proxy ed executor](/it/docs/proxy-and-executor)
