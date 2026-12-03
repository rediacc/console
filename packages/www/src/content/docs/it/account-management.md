---
title: Gestione dell'account
description: Organizzazioni, membri, ruoli e team in Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: it
sourceHash: "19c305452e698e2c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Gestione dell'account

Registrando un account si crea automaticamente un'organizzazione. L'organizzazione è il contenitore di primo livello per macchine, repository, abbonamenti e persone invitate a lavorarci. Ogni account ha una sola organizzazione, e tutti i team e le risorse appartengono a essa. Piani, fatturazione e licenze sono trattati in [Abbonamento e licenze](/it/docs/subscription-licensing).

![Flusso di registrazione](/img/account-registration-flow.svg)

## Organizzazioni

Ogni organizzazione ha un nome univoco, che per impostazione predefinita è l'email del proprietario, un abbonamento e un team predefinito a cui ogni membro si unisce automaticamente. I nuovi account iniziano con una prova di 14 giorni. La regione dei dati scelta in fase di registrazione è definitiva, e il badge della regione nel portale la mostra. Vedi [Regioni dei dati](/it/docs/data-regions). Gli account sul canale Edge mostrano un badge Edge nella barra laterale. Vedi [Canali di rilascio](/it/docs/release-channels).

## Membri e ruoli

![Gerarchia dei ruoli](/img/account-role-hierarchy.svg)

| Ruolo | Funzionalità |
|---|---|
| Owner | Controllo completo: fatturazione, trasferimento della proprietà, tutti i membri e i team |
| Admin | Invitare e rimuovere membri, gestire i team, revocare i token API |
| Member | Consultare i dati dell'organizzazione, creare token API, usare i team assegnati |

Solo il proprietario gestisce la fatturazione: avvio di un piano, cambio del metodo di pagamento, upgrade o disdetta. Con la disdetta l'account passa al piano gratuito Community.

### Invitare un membro

1. Apri **Organization > Members** nel portale.
2. Seleziona **Invite** e inserisci l'email di lavoro.
3. Invia l'invito. Resta in sospeso finché non viene accettato.

Gli inviti in sospeso contano per il limite di utenti del piano. Rimuovendo un membro si revocano subito i suoi token API e i token dell'archivio di configurazione.

## Team

I team delimitano le risorse all'interno di un'organizzazione. Ogni organizzazione parte con un team predefinito.

![Struttura dei team](/img/account-team-structure.svg)

| Ruolo nel team | Funzionalità |
|---|---|
| Team Admin | Aggiungere e rimuovere i membri del team |
| Member | Usare le risorse del team |

I proprietari e gli admin dell'organizzazione possono accedere a ogni team senza esserne membri.

## Correlati

- [Sicurezza dell'account e API](/it/docs/account-security)
- [Abbonamento e licenze](/it/docs/subscription-licensing)
- [Certificati di delega](/it/docs/license-chain-delegation)
- [Avvisi del portale e notifiche email](/it/docs/portal-notifications)
