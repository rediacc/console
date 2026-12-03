---
title: Amministrazione dei partner
description: Come gli amministratori root gestiscono partner, candidature, deal, preventivi, certificati, esami e licenze di valutazione.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: it
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Amministrazione dei partner

Queste pagine riservate al root, sotto **/account/admin**, gestiscono il programma partner. Il lato partner è descritto nel [Portale partner](/it/docs/partner-portal).

## Partner e candidature

| Pagina | Percorso | Uso |
|---|---|---|
| Partners | `/account/admin/partners` | Elenco dei partner attivi con azienda, livello e data di ingresso. Filtra per livello e stato |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, sospensione e riattivazione, approvazione della scheda nella directory pubblica, deroga ai limiti di valutazione, checklist di conformità, membri, certificati e deal |
| Applications | `/account/admin/partner-applications` | Coda delle richieste di adesione. **Review** mostra i dettagli. **Approve** crea l'organizzazione del partner e invia per email un link di accesso. **Reject** richiede un motivo che il candidato vede |

Il livello effettivo torna a Registered quando un partner Silver o superiore non ha due certificati validi.

## Deal e preventivi

| Pagina | Percorso | Uso |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Coda dei deal registrati. Un dominio registrato da più di un partner è segnalato come conflitto. **Approve** avvia la finestra di protezione di 90 giorni. **Reject** richiede un motivo. Un preventivo emesso mostra lo stato della concessione, con **Grant manually** dove serve |
| Quotes | `/account/admin/partner-quotes` | Preventivi emessi di tutti i partner con cliente, valore totale del contratto, margine e validità. Filtra per partner e per concessione della licenza avvenuta o meno |
| Quote detail | `/account/admin/partner-quotes/:id` | Riepilogo della proposta, economia del partner, deal collegato e cliente |

Nel dettaglio del preventivo, **Record payment and grant license** porta l'abbonamento del cliente all'edizione quotata una volta arrivato il pagamento. La concessione non può essere annullata e una licenza di valutazione attiva viene sostituita.

## Certificazione

| Pagina | Percorso | Uso |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Crea e modifica le domande d'esame per percorso, argomento e difficoltà, con opzioni, risposta corretta e spiegazione. **Deactivate** toglie una domanda dai nuovi esami e mantiene consultabili i tentativi precedenti |
| Certificates | `/account/admin/certificates` | Certificazioni di tutti i partner, filtrabili per partner. **Revoke** ritira subito un certificato |
| Catalog versions | `/account/admin/catalog-versions` | Cataloghi dell'offer builder pubblicati. **View** mostra una versione. Per pubblicarne una nuova si incolla il relativo JSON, che viene convalidato prima del salvataggio |

## Supervisione delle valutazioni

La pagina **/account/admin/evals** elenca le licenze di valutazione emesse dai partner, con partner, cliente, piano e date di emissione e scadenza. Filtra per stato e per licenze in scadenza entro sette giorni. **Revoke** termina una valutazione, sospende l'abbonamento di prova del cliente e libera uno degli slot di valutazione del partner.

## Correlati

- [Portale di amministrazione](/it/docs/admin-portal)
- [Portale partner](/it/docs/partner-portal)
