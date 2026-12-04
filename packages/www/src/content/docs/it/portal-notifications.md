---
title: Avvisi del portale e notifiche e-mail
description: La pagina Avvisi per gli allarmi di licenza, backup e account, e la pagina Comunicazioni che stabilisce quali e-mail invia il portale.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: it
sourceHash: "a7e3e674a54b3a09"
sourceCommit: "0e8161e5b7993fab22099313991f98621e821318"
---

# Avvisi del portale e notifiche e-mail

Il portale segnala gli eventi in due posti. Avvisi è l'elenco, dentro il portale, degli allarmi di licenza, backup e account. Comunicazioni decide quali di questi eventi arrivano anche via e-mail.

## Avvisi

La pagina Avvisi, su **/account/notices**, serve a scoprire cosa richiede attenzione senza aspettare un'e-mail: una licenza vicina alla scadenza di aggiornamento, un backup non riuscito, un certificato in scadenza. Gli avvisi vengono conservati per 180 giorni. La campanella nell'intestazione del portale mostra il numero di avvisi non letti e apre gli ultimi, e Mostra tutti porta alla pagina completa.

Azioni principali:

- **Segna come letto** e **Segna tutti come letti** azzerano lo stato di non letto.
- **Ignora** rimuove un avviso dall'elenco.
- **Mostra elementi** espande un avviso che raggruppa più repository o licenze. I nomi dei repository compaiono dopo lo sblocco dell'archiviazione della configurazione; fino ad allora ogni elemento mostra i primi 8 caratteri del suo GUID.
- **Apri la timeline** compare su un avviso di anomalia forense e porta alla timeline del repository interessato.
- **Carica altri** risale ulteriormente nella cronologia.

Un avviso di licenza elenca ogni licenza con le date di aggiornamento e di scadenza definitiva e il comando esatto che la rinnova, come `rdc plan status`. Una licenza il cui repository non esiste più si rimuove con `rdc plan retire <guid>` oppure con Ignora nella pagina Piano.

### Popup

Un nuovo avviso compare anche come popup in basso a destra nel portale, in una sola scheda del browser alla volta. Gli avvisi esistenti prima della prima visita in un browser non compaiono come popup.

- **Segna come letto** elimina l'avviso e il contatore della campanella.
- **Chiudi** nasconde il popup e lascia l'avviso non letto.
- I popup informativi e di avvertimento si nascondono dopo 10 secondi, in pausa al passaggio del mouse e al focus. I popup critici restano finché non si interviene.
- Ne compaiono al massimo tre alla volta, e un `+N more` apre la campanella.

L'interruttore **Show popups**, sotto **In the portal** nella pagina Comunicazioni, disattiva i popup. La campanella non cambia.

## Comunicazioni

La pagina Comunicazioni, su **/account/notifications**, serve a scegliere quali e-mail invia il portale. Le preferenze sono per membro, e ogni interruttore ha effetto subito.

La pagina ha tre gruppi:

- **Sicurezza.** Le modifiche a password, e-mail e autenticazione a due fattori vengono sempre inviate e mostrano un badge Obbligatorio. Gli accessi da nuovi dispositivi, le approvazioni di dispositivi CLI, la creazione di token API, i blocchi dopo accessi non riusciti e le sessioni revocate possono essere disattivati.
- **Organizzazione e prodotto.** Inviti accettati, modifiche di ruolo e di team, promemoria di aggiornamento e scadenza dei repository, promemoria di rinnovo delle licenze, stato dei backup, scadenza di certificati, valutazioni e certificati di delega, e avvisi di anomalia forense. Un evento viene inviato solo se il ruolo del membro lo rende rilevante.
- **Newsletter.** Iscriviti o Annulla iscrizione controlla gli aggiornamenti di prodotto e la newsletter, indipendentemente dalle e-mail dell'account elencate sopra.
