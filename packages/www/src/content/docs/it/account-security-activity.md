---
title: Attività, sessioni e impostazioni
description: Consulta le sessioni di accesso e gli eventi dell'account, e gestisci profilo, password e autenticazione a due fattori.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: it
sourceHash: "26539a11dfb215b1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Attività, sessioni e impostazioni

Due pagine del portale riguardano la sicurezza personale: Activity mostra chi ha fatto cosa e da dove, mentre Account settings raccoglie i dati di accesso.

## Attività e sessioni

La pagina Activity, su **/account/activity**, elenca ogni sessione attiva con il relativo indirizzo IP e dispositivo.

- **Revoca** termina una sessione.
- **Revoke other sessions** termina tutte tranne quella corrente.

Sotto le sessioni c'è la cronologia degli eventi, con un filtro per tipo, l'origine e l'autore di ogni evento e **Visualizza dettagli** per il record completo.

La cronologia ha due ambiti. Personal mostra solo gli eventi del membro. Organization mostra gli eventi di tutti i membri a proprietari e admin, e un selettore di ambito la limita al team corrente o la estende a tutti i team.

`rdc` aggiunge a questa cronologia i suoi comandi sulle macchine. Un evento di questo tipo contiene i nomi della macchina e dell'app, il comando, il suo risultato e, dopo un errore, un testo di errore. Viene conservato per tre mesi. Su un [server degli account self-hosted](/it/docs/on-premise) viene conservato quanto gli altri eventi presenti.

## Impostazioni dell'account

La scheda Account della finestra delle impostazioni, su **/account/settings**, contiene i dati di accesso. Un riepilogo di sicurezza mostra il numero di sessioni attive e l'ultimo evento di sicurezza, con un link ad Activity.

- **Profilo.** Il nome dell'azienda e l'email dell'account. La modifica dell'email viene verificata via email.
- **Nome visualizzato.** La modifica viene inviata con una motivazione e ha effetto quando un amministratore la approva. Una richiesta in sospeso o rifiutata mostra la relativa nota.
- **Password.** Cambia la password attuale, oppure impostane una su un account che accede solo con magic link.
- **Autenticazione a due fattori.** Attiva un'app di autenticazione, oppure disattivala confermando un codice di verifica.
- **Segnalazioni di errore.** Scegli se le segnalazioni di errore della CLI vengono condivise con gli admin dell'organizzazione, e se la console propone di inviare una segnalazione quando un problema di Rediacc causa un errore.

## Correlati

- [Sicurezza dell'account e API](/it/docs/account-security)
- [Gestione dell'account](/it/docs/account-management)
