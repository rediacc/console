---
title: App mobile
description: Avvisi nel browser e nell'app dello store, impostazione del server, sblocco con il telefono e build di prova non firmate dell'app Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: it
sourceHash: "8ec4ce92333883e2"
sourceCommit: "910deb4e3d0001d4d3a4c6641ed0cf525923f0ef"
---

# App mobile

L'app Rediacc è un guscio nativo sottile attorno al portale web. Apre il portale del server che ospita l'account, così ogni schermata corrisponde a quel server.

## Avvisi

Gli avvisi contengono solo identificativi, mai dati dei repository, e aprono l'approvazione, il caso o la chat automatica che indicano.

- **Gli avvisi del browser** funzionano su ogni installazione. Il portale si può installare come app dal browser, e il browser mostra una notifica di sistema anche con la scheda chiusa. Si attivano dalla scheda delle impostazioni.
- **Gli avvisi dell'app dello store** sono notifiche native inviate dal cloud Rediacc. Le installazioni gestite da un'azienda li inoltrano solo dopo che l'amministratore ha attivato l'inoltro. L'inoltro trasporta un identificativo dell'installazione e un identificativo opaco, mai contenuti.

## Scegliere il server

La prima schermata chiede su quale server Rediacc si trova l'account. Il cloud Rediacc offre eu, us e asia. Un'azienda che gestisce Rediacc in proprio inserisce il suo indirizzo, per esempio `https://portal.example.com`. L'indirizzo viene verificato con le informazioni pubbliche del server e la versione della sua API prima del salvataggio. Si possono salvare più server, e l'app apre quello selezionato.

## Sblocco con il telefono

Per sbloccare la configurazione si usa una passkey del telefono. L'app chiama il servizio passkey della piattaforma con l'estensione PRF, quindi la chiave viene derivata sul dispositivo e il server non la vede mai. Su un server personalizzato, iOS accede tramite la finestra di autenticazione web del sistema, sulle pagine del server stesso.

## Build non firmate

Le build di prova restano non firmate finché non esistono gli account degli store: un APK di debug Android, un bundle Android e una build per il simulatore iOS. La [pagina dei download](/it/downloads) le elenca con i rispettivi checksum SHA-256, e una build va verificata con il suo checksum prima dell'installazione. Le build Android girano su un emulatore con un provider di credenziali di prova, così il flusso di sblocco si testa senza un telefono fisico.
