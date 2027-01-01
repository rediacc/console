---
title: Clienti, deal e offerte dei partner
description: Come i partner gestiscono clienti e licenze di test, registrano deal e costruiscono offerte per i clienti.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: it
sourceHash: "8923f161751aa8d1"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Clienti, deal e offerte dei partner

Queste pagine sotto **/account/partner** coprono il lavoro commerciale di un partner: clienti, licenze di test, deal registrati e offerte.

## Clienti

La pagina **/account/partner/customers** elenca le organizzazioni gestite dal partner, con ricerca per azienda o contatto. Un indirizzo digitato non crea alcun account e non invia email. Il cliente si collega accettando un link:

1. Selezionare **Aggiungi cliente** e inserire l'azienda, il nome del contatto e, se si vuole, un'email di contatto. L'email è solo un appunto.
2. Copiare il link mostrato dal portale e inviarlo al cliente. Vale una volta, fino alla data indicata.
3. Il cliente apre il link, accede con il proprio account e accetta. Può accettare solo il proprietario della sua organizzazione.

Il cliente risulta quindi accettato e non più in attesa. Finché attende, **Crea un nuovo link** annulla i link precedenti, e l'email di contatto si può annotare o correggere. Un cliente appartiene a un solo partner.

### Annullare un'accettazione errata

Se ha accettato l'account sbagliato, un admin partner apre la pagina del cliente e seleziona **Account sbagliato?**. Il cliente torna in attesa, i vecchi link non funzionano più e se ne può inviare uno nuovo. Il portale rifiuta finché il cliente ha una licenza di test attiva (prima revocarla), un'offerta emessa (prima archiviarla) o una licenza a pagamento in corso (contattare il supporto). Il supporto gestisce anche il caso di un cliente collegato prima che esistessero i link cliente.

## Licenze di test

La pagina del cliente **/account/partner/customers/:id** mostra i contatti e le licenze di test. Le azioni seguenti richiedono un cliente che ha accettato.

- **Invia link di accesso** invia al cliente un link di accesso via email.
- **Emetti licenza di test** è per un cliente che valuta seriamente Enterprise. Dura il numero di giorni scelto, fino a un massimo. C'è una licenza di test per cliente; se emessa per errore, può essere revocata entro 24 ore ed emessa di nuovo. Il partner ha un limite di licenze attive contemporaneamente.
- Ogni licenza si può scaricare, reinviare o revocare. La revoca termina l'accesso del cliente.

I clienti vedono la loro licenza di test nella scheda Test licenses descritta in [Abbonamento e licenze](/it/docs/subscription-licensing).

## Deal

Registrare un deal protegge il margine del partner su un'opportunità per 90 giorni dopo l'approvazione del deal. In quel periodo un solo deal approvato può riservare un cliente, identificato dal dominio aziendale. Si può comunque inviare una seconda registrazione. Il portale segnala allora che ne esiste una approvata, e la seconda non può essere approvata finché vale la prima.

1. Apri **/account/partner/deals/new**.
2. Scegli un cliente esistente oppure inseriscine uno nuovo (azienda e dominio).
3. Inserisci il valore e la valuta, una data di chiusura prevista sufficientemente lontana e una descrizione. Un rinnovo non può essere registrato come nuovo deal.
4. Invia per l'approvazione.

L'elenco su **/account/partner/deals** mostra numero, cliente, valore, stato e finestra di protezione, filtrabile per stato. La pagina di un deal su **/account/partner/deals/:id** mostra la descrizione, la cronologia degli stati, la finestra di protezione e le offerte collegate. Finché il deal è approvato e dentro la sua finestra, lo sconto per deal registrato si applica alle offerte collegate. **Segna come vinta** e **Segna come persa** funzionano solo mentre la finestra è aperta.

## Offerte

La pagina su **/account/partner/offers** elenca le proposte per i clienti con numero del preventivo, stato e ultimo aggiornamento. **Nuova offerta** richiede un nome e un cliente. Una riga si può aprire, duplicare, archiviare una volta emessa, o eliminare finché è una bozza.

Il builder su **/account/partner/offers/:id** ha le sezioni **Configurazione**, **Capacità** e **Riduzioni di funzionalità**, una per ogni servizio (formazione, supporto, migrazione, ripristino e sicurezza), **Servizi inclusi** e **Sconto**, e `/account/partner/offers/:id/:section` ne apre una. Le modifiche si salvano automaticamente, e un deal registrato si collega nella sezione **Sconto**. **Emetti preventivo** congela un'istantanea, assegna un numero di preventivo e rende l'offerta di sola lettura.

La proposta su **/account/partner/offers/:id/proposal** è la vista rivolta al cliente. **Scarica PDF** produce il documento da inviare.

## Servizi inclusi

Una trattativa grande porta altri servizi senza costi: un pacchetto di sicurezza, più posti nella formazione di gruppo pubblica e, per le trattative più grandi, il supporto 24/7. La sezione **Servizi inclusi** del builder mostra quali ha la trattativa e che cosa manca per il prossimo. I servizi del team di Rediacc iniziano nella data indicata nel contratto firmato.

- Si aggiungono da soli. La proposta riporta ognuno con il suo valore di listino e indica chi lo fornisce.
- La soglia si misura sul valore di listino della trattativa per l'intera durata. Lo sconto del partner non la cambia.
- Rediacc li paga e li fornisce. Il partner non paga nulla e non guadagna nulla su questi servizi.
- Un pacchetto più grande che ne contiene uno incluso costa solo la differenza. Il partner acquista questa differenza al suo solito prezzo di acquisto.

Un partner con un certificato valido può fornire per Rediacc un pacchetto di sicurezza o posti di formazione, per un compenso fisso:

1. Emetti il preventivo, apri la sezione **Servizi inclusi** e seleziona **Chiedi di fornirlo**. Le due parti si accordano per ogni ordine. Anche Rediacc può chiedere a un partner. La richiesta compare nella pagina **Offerte**.
2. Quando le due parti sono d'accordo, la proposta indica il partner per conto di Rediacc. Il partner fornisce il servizio entro 90 giorni dall'ordine.
3. Dopo la conferma del cliente, il partner invia la sua fattura e inserisce il numero nella pagina **Offerte**. Rediacc paga entro 30 giorni.

## Correlati

- [Portale partner](/it/docs/partner-portal)
- [Amministrazione dei partner](/it/docs/admin-portal-partners)
