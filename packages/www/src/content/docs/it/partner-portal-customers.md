---
title: Clienti, deal e offerte dei partner
description: Come i partner gestiscono clienti e licenze di valutazione, registrano deal e costruiscono offerte per i clienti.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: it
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Clienti, deal e offerte dei partner

Queste pagine sotto **/account/partner** coprono il lavoro commerciale di un partner: clienti, valutazioni, deal registrati e offerte.

## Clienti

La pagina su **/account/partner/customers** elenca le organizzazioni gestite dal partner, con ricerca per azienda o contatto.

1. Seleziona **Add customer** e inserisci l'azienda, il nome di un contatto e, se vuoi, l'email del contatto.
2. L'aggiunta non invia alcuna email. Il contatto riceve un link di accesso quando viene emessa la prima offerta.
3. Un'email del contatto mancante si può aggiungere una volta dall'elenco.

Un cliente appartiene a un solo partner.

## Licenze di valutazione

La pagina del cliente su **/account/partner/customers/:id** mostra i dati di contatto e le licenze di valutazione.

- **Send login link** invia al cliente per email un link di accesso.
- **Issue eval license** crea una valutazione per un numero di giorni a scelta, fino a un massimo. Ogni cliente ha una licenza attiva, e il partner ha un limite di licenze contemporanee.
- Ogni licenza si può scaricare, inviare di nuovo per email o revocare. La revoca termina l'accesso del cliente.

Nella scheda Trials descritta in [Abbonamento e licenze](/it/docs/subscription-licensing) il cliente vede le valutazioni.

## Deal

Registrare un deal protegge il margine del partner su un'opportunità per 90 giorni dopo l'approvazione del deal.

1. Apri **/account/partner/deals/new**.
2. Scegli un cliente esistente oppure inseriscine uno nuovo (azienda e dominio).
3. Inserisci il valore e la valuta, una data di chiusura prevista sufficientemente lontana e una descrizione. Un rinnovo non può essere registrato come nuovo deal.
4. Invia per l'approvazione.

L'elenco su **/account/partner/deals** mostra numero, cliente, valore, stato e finestra di protezione, filtrabile per stato. La pagina di un deal su **/account/partner/deals/:id** mostra la descrizione, la cronologia degli stati, la finestra di protezione e le offerte collegate. Finché il deal è approvato e dentro la sua finestra, lo sconto per deal registrato si applica alle offerte collegate. **Mark won** e **Mark lost** funzionano solo mentre la finestra è aperta.

## Offerte

La pagina su **/account/partner/offers** elenca le proposte per i clienti con numero del preventivo, stato e ultimo aggiornamento. **New offer** richiede un nome e un cliente. Una riga si può aprire, duplicare, archiviare una volta emessa, o eliminare finché è una bozza.

Il builder su **/account/partner/offers/:id** ha sezioni per configurazione, capacità, funzionalità, formazione, supporto, migrazione, ripristino, sicurezza, sblocchi e sconto, e `/account/partner/offers/:id/:section` ne apre una. Le modifiche si salvano automaticamente, e un deal registrato si collega nella sezione dello sconto. **Issue quote** congela un'istantanea, assegna un numero di preventivo e rende l'offerta di sola lettura.

La proposta su **/account/partner/offers/:id/proposal** è la vista rivolta al cliente. **Download PDF** produce il documento da inviare.

## Correlati

- [Portale partner](/it/docs/partner-portal)
- [Amministrazione dei partner](/it/docs/admin-portal-partners)
