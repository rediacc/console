---
title: "Regioni dei dati"
description: "Dove vengono memorizzati i dati dell'account, cosa è garantito per regione e come funziona la residenza regionale dei dati."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: it
sourceHash: "5f34880b7a0065fa"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

# Regioni dei dati

Un account viene creato in una regione dei dati, e i suoi dati sono conservati nello storage di quella regione. La scelta è definitiva: un account non può spostarsi in un'altra regione, e non esiste alcun percorso di migrazione. La regione va scelta in base a dove i dati devono risiedere per legge, non a dove si trovano oggi i server.

## Regioni

| Regione | Dominio | Posizione |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Unione Europea |
| Stati Uniti (US) | `us.rediacc.cloud` | Nord America orientale |
| Asia Pacifico | `asia.rediacc.cloud` | Asia Pacifico |

La posizione è una regione Cloudflare, non la città di un data center, e Cloudflare, un'azienda statunitense, non promette una città.

Il prodotto gira sui domini `rediacc.cloud`. La documentazione e il sito di marketing si trovano su `www.rediacc.com`, il cui selettore di regione suggerisce una regione in base alla posizione del visitatore al momento della registrazione, e al login rimanda alla regione dell'account dopo un breve conto alla rovescia annullabile. Le aziende con una distribuzione propria usano l'opzione "Enterprise customer?" del selettore. Per individuare la regione viene inviato solo il dominio dell'email, e l'indirizzo serve solo a precompilare la pagina di accesso.

## Cosa resta nella regione

- **Dati dell'account:** email, nome, organizzazione, appartenenza ai team, nomi delle macchine e il registro di audit. Sono leggibili presso Cloudflare.
- **Record di fatturazione e abbonamento:** piano, attivazioni ed emissioni di licenze.
- **Blob di configurazione cifrati:** cifrati sul client, illeggibili dal server.
- **Backup in hosting:** cifrati prima del caricamento con chiavi detenute dal cliente.
- **Email transazionali:** reimpostazioni della password, magic link e notifiche, inviate da un endpoint regionale. L'Asia Pacifico usa l'endpoint EU.

## Cosa è globale

- **Artefatti di rilascio della CLI:** binari pubblici su una CDN globale.
- **Sito di marketing e documentazione:** serviti in tutto il mondo dai nodi edge.

## Infrastruttura per regione

| Componente | EU | US | Asia Pacifico |
|---|---|---|---|
| Database | Suggerimento Europa orientale | Suggerimento Nord America orientale | Suggerimento Asia Pacifico |
| Archivio di configurazione, backup e audit | Giurisdizione EU (garantita) | Nessuna giurisdizione (al meglio) | Nessuna giurisdizione (al meglio) |
| Email | Francoforte | Virginia | Francoforte |

Nella regione EU, lo storage per configurazioni, backup e registro di audit è vincolato a una giurisdizione garantita, che Cloudflare applica come restrizione rigida. La collocazione del database e lo storage di US e Asia Pacifico usano suggerimenti di posizione, applicati al meglio. Cloudflare non garantisce che vengano eseguiti nella regione suggerita.

Cloudflare resta un'azienda statunitense soggetta al diritto statunitense. Ogni piano con un account può anche eseguire il servizio account sul proprio server: vedi [Installazione on-premise](/it/docs/on-premise).

Ogni regione ha il proprio database e il proprio storage, e non esistono query tra regioni. Tre flussi di dati le attraversano. Le email per l'Asia Pacifico partono dall'endpoint UE. La telemetria di tutte le regioni va a un endpoint nell'UE. Se un'organizzazione ha accettato il testo su Rediacc AI, le sue chat passano attraverso la rete mondiale di Cloudflare fino ad Anthropic. Anthropic può trattarle negli Stati Uniti, in Europa, in Asia e in Australia, e archivia i dati negli Stati Uniti. L'[Accordo sul trattamento dei dati](/it/data-processing-agreement) riporta i dettagli.

## Cifratura della configurazione

Ogni blob di configurazione è cifrato sul client prima del caricamento, quindi il server conserva solo testo cifrato. Un'unica chiave dell'organizzazione cifra ogni configurazione, e ogni membro la apre con una passkey o un codice di ripristino. Il server non possiede mai quella chiave. Vedi [Archivio di configurazione](/it/docs/config-storage).

## Per la verifica di conformità

- Un account utente esiste in una sola regione.
- Ogni regione ha il proprio database e il proprio bucket di storage.
- Rediacc conserva la chiave dell'organizzazione solo in forma sigillata e non può aprirla. Il servizio di comandi ospitato riceve le chiavi delle parti della configurazione che apre ([quali parti, e per quanto tempo](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Correlati

- [Conformità GDPR](/it/docs/legal-gdpr)
- [Sovranità dei dati](/it/docs/legal-data-sovereignty)
- [Archivio di configurazione](/it/docs/config-storage)
- [Gestione dell'account](/it/docs/account-management)
