---
title: "Certificati di delega"
description: "Regole di validità, limite di un solo certificato attivo e flusso di lavoro nel portale per i certificati di delega delle installazioni on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: it
sourceHash: "a3d1a527c6db0f6e"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Certificati di delega

Un certificato di delega autorizza un'installazione on-premise a firmare le licenze con la propria chiave, entro i limiti dell'abbonamento. Le organizzazioni le cui macchine raggiungono il server account di Rediacc non ne hanno bisogno. La pagina del portale su **/account/delegation-certs** è visibile a ogni cliente, e a variare in base al piano sono solo i limiti di validità.

## Cosa contiene un certificato

Il certificato indica l'abbonamento e incorpora i limiti del piano: macchine, dimensione dei repository ed emissioni mensili. Imposta inoltre un tetto alle emissioni totali, la chiave pubblica del server on-premise, il punto di partenza della catena e la finestra di validità. Lo firma Rediacc, quindi non può essere modificato.

## Validità

| Piano | Validità predefinita | Massimo |
|---|---|---|
| Gratuito | 15 giorni | 30 giorni |
| Professional | 60 giorni | 120 giorni |
| Business | 90 giorni | 180 giorni |
| Enterprise | 120 giorni | 365 giorni |

Il valore predefinito si applica quando non viene richiesta alcuna durata, e il massimo è la durata più lunga richiedibile. Il supporto può impostare un valore personalizzato su un abbonamento, che sostituisce sia il valore predefinito sia il massimo, tra 1 e 365 giorni. Ogni certificato è inoltre limitato alla data di fine dell'abbonamento più 3 giorni di tolleranza, quindi gli abbonamenti mensili ricevono certificati allineati al ciclo di fatturazione.

La finestra di creazione mostra in anteprima la durata effettiva e indica perché è stata ridotta: il massimo del piano, una deroga dell'abbonamento o la fine dell'abbonamento.

Le installazioni con rinnovo automatico rinnovano quando resta circa un terzo della validità, ma mai prima del numero di giorni configurato rispetto alla scadenza (14 per impostazione predefinita).

## Un solo certificato attivo

Un abbonamento ha al massimo un certificato attivo. Ogni installazione applica le proprie quote rispetto al proprio registro locale, quindi più certificati moltiplicherebbero la quota senza modo di riconciliarla. Ambienti come produzione, staging e disaster recovery richiedono un abbonamento ciascuno.

Creare un secondo certificato mostra una finestra con due scelte:

- **Renew (consigliata).** Estende la catena esistente. Le licenze già emesse continuano a funzionare.
- **Revoke and Create New.** Avvia una nuova catena. Le licenze emesse con il vecchio certificato smettono di essere verificabili quando ne termina la validità. Usala solo dopo il passaggio a una nuova installazione con una chiave diversa, oppure dopo una chiave compromessa.

La creazione è limitata a 10 tentativi per ogni 24 ore consecutive per abbonamento, tentativi falliti compresi. Il portale indica quando riprovare.

## Chi può fare cosa

| Azione | Owner | Admin | Member |
|---|---|---|---|
| Elencare, visualizzare, scaricare | Sì | Sì | Sì |
| Creare, revocare, generare il token di rinnovo automatico, gestire un rinnovo air-gapped | Sì | Sì | No |

## Attivare il rinnovo automatico

`rdc server install` lo attiva quando è l'account con cui si è effettuato l'accesso a emettere il certificato. Crea un token e scrive i valori `UPSTREAM_URL` e `UPSTREAM_API_KEY` nelle impostazioni del server. Il portale non ha un pulsante per questo token.

Il token non scade mai e non dà accesso all'account: può rinnovare il certificato e, se attivi l'inoltro dei messaggi push, inviarli. Le impostazioni dell'ambiente sono in [Installazione on-premise](/it/docs/on-premise).

## Correlati

- [Catena di licenze e delega](/it/docs/license-chain)
- [Rinnovo air-gapped e audit](/it/docs/license-chain-air-gapped)
- [Installazione on-premise](/it/docs/on-premise)
