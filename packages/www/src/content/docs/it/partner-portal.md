---
title: Portale partner
description: Come entrare nel programma partner di Rediacc, gestire il team e il profilo del partner e ottenere la certificazione.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: it
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portale partner

Il portale partner è la parte del portale web riservata ai membri del programma partner di Rediacc, sotto **/account/partner**. Copre l'ingresso nel programma, la certificazione, la gestione di clienti e licenze di valutazione, la registrazione dei deal e la costruzione delle offerte. Chi appartiene sia al programma sia a un account normale ne sceglie uno all'accesso e può cambiare dalla barra laterale. Un account esterno al programma vede un avviso che indica che serve l'accesso partner. Clienti, deal e offerte sono descritti in [Clienti, deal e offerte dei partner](/it/docs/partner-portal-customers).

## Entrare nel programma

1. Apri il link nell'email di invito. Porta a **/account/partner/invite/accept**.
2. Il link ti unisce all'organizzazione partner e prosegue verso il portale.

Un link senza il suo token, scaduto o già usato mostra una spiegazione. Un amministratore partner può inviare un nuovo invito.

## Dashboard, team e profilo

| Pagina | Percorso | Uso |
|---|---|---|
| Dashboard | `/account/partner` | Avanzamento di livello con i requisiti del livello successivo, un avviso quando i certificati scadono entro 30 giorni, deal recenti, traguardi e serie di allenamenti |
| Team | `/account/partner/team` | Membri e inviti in sospeso. Gli admin partner possono **Invite member** con l'email di lavoro, **Remove** un membro e **Cancel** un invito. Gli altri membri vedono solo l'elenco |
| Public profile | `/account/partner/profile` | La scheda nella directory pubblica Find a partner. L'inserimento è facoltativo. Campi: nome visualizzato, descrizione, URL del logo, Paesi, lingue e servizi. **Save listing** li memorizza |

Un amministratore approva ogni scheda, e la modifica di qualsiasi campo pubblico la rimanda in approvazione. Solo un admin partner può modificare.

## Ottenere la certificazione

1. Apri **/account/partner/study**. Tre percorsi (vendite, tecnico e clustering) sono sequenze di moduli.
2. Apri un modulo. La sua lezione contiene attività interattive, e **Mark complete** si sblocca dopo che ogni attività è stata provata.
3. Quando i moduli di un percorso sono completati, il passo successivo è **Take the exam**.
4. Apri **/account/partner/exam/:track** e seleziona **Start exam**. L'esame ha 20 domande in 30 minuti. **Submit exam** lo valuta.
5. Un punteggio di 10 o più è superato e rilascia un certificato standard. Un punteggio di 17 o più rilascia il certificato Pro. Dopo un esito negativo, la vista del risultato consiglia i moduli da rivedere.

L'allenamento giornaliero su **/account/partner/drill** consiste in cinque domande al giorno senza timer. Una risposta sbagliata non costa nulla, ogni risposta mostra una spiegazione e il riepilogo mostra la serie attuale e quella più lunga.

## Certificati

La pagina su **/account/partner/certificates** elenca i certificati con numero, titolare, percorso, date e stato. **Download PDF** ne salva uno, e **Copy verification link** fornisce un link che chiunque può aprire. Le date di rinnovo determinano gli avvisi della dashboard.

La pagina pubblica su **/account/verify** controlla il numero di un certificato, e **/account/verify/:certificateNumber** apre direttamente il risultato. Non serve alcun accesso. Mostra titolare, percorso, programma, stato e date, oppure indica che il numero non è stato trovato.

## Supporto alle vendite

L'indice su **/account/partner/enablement** raccoglie argomenti di discussione e guide: cos'è Rediacc, un elevator pitch, le funzionalità principali, una guida al primo incontro, la gestione delle obiezioni, il posizionamento competitivo, un selettore di soluzioni, prodotto contro servizi e una spiegazione dei prezzi. Ogni argomento si apre su **/account/partner/enablement/:slug**.

## Correlati

- [Clienti, deal e offerte dei partner](/it/docs/partner-portal-customers)
- [Amministrazione dei partner](/it/docs/admin-portal-partners)
- [Abbonamento e licenze](/it/docs/subscription-licensing)
