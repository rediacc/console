---
title: Gestione dell'account
description: Organizzazioni, membri, ruoli e team in Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: it
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Gestione dell'account

Registrando un account si crea automaticamente un'organizzazione. L'organizzazione è il contenitore di primo livello per macchine, repository, abbonamenti e persone invitate a lavorarci. Ogni account ha una sola organizzazione, e tutti i team e le risorse appartengono a essa. Piani, fatturazione e licenze sono trattati in [Abbonamento e licenze](/it/docs/subscription-licensing).

![Flusso di registrazione](/img/account-registration-flow.svg)

## Organizzazioni

Ogni organizzazione ha un nome univoco, che per impostazione predefinita è l'email del proprietario, un abbonamento e un team predefinito a cui ogni membro si unisce automaticamente. I nuovi account iniziano con il piano Gratuito. La regione dei dati scelta in fase di registrazione è definitiva, e il badge della regione nel portale la mostra. Vedi [Regioni dei dati](/it/docs/data-regions).

## Limiti del piano

Ogni piano stabilisce il numero di licenze incluse in un abbonamento e i limiti che ne derivano. Una licenza copre fino a 5 macchine. Vedi [Macchine e cluster](/it/docs/subscription-licensing-slots) per come viene conteggiata una macchina.

| Piano | Licenze | Macchine | Dimensione del repository (GB) | Configurazioni al mese | Utenti | Repository | CPU per macchina |
|---|---|---|---|---|---|---|---|
| Licenza gratuita | 1 | Qualsiasi numero | 3 | 0 | 1 | 1 | 16 |
| Gratuito | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | Da 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 per licenza | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per licenza | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | Da 1 a {{limit:BUSINESS.floatingMax}} | 5 per licenza | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per licenza | Nessun limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o più | 5 per licenza | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per licenza | Nessun limite | Nessun limite | Nessun limite |

La dimensione del repository e le configurazioni al mese di Enterprise sono valori predefiniti che un preventivo Enterprise può aumentare.

## Membri e ruoli

![Gerarchia dei ruoli](/img/account-role-hierarchy.svg)

| Ruolo | Funzionalità |
|---|---|
| Owner | Controllo completo: fatturazione, trasferimento della proprietà, tutti i membri e i team |
| Admin | Invitare e rimuovere membri, gestire i team, revocare i token API |
| Member | Consultare i dati dell'organizzazione, creare token API, usare i team assegnati |

Solo il proprietario gestisce la fatturazione: avvio di un piano, modifica del profilo di fatturazione, upgrade o disdetta. Un piano disdetto resta attivo fino alla fine del periodo già pagato, poi l'account passa al piano Gratuito. Vedi [Disdire e recedere](/it/docs/subscription-licensing#cancelling-and-withdrawing).

### Invitare un membro

1. Apri **Organization > Members** nel portale.
2. Inserisci l'email di lavoro sotto **Invita membro**.
3. Seleziona **Invia invito**. L'invito resta in sospeso finché non viene accettato.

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
