---
title: Portale partner
description: A cosa serve ogni pagina del portale partner Rediacc, dalla dashboard e dal programma di studio ai clienti, alle trattative e alle offerte.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: it
sourceHash: "80b3664c74935763"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portale partner

Il portale partner è la parte del portale web riservata ai membri del programma partner Rediacc, sotto **/account/partner**. Copre quattro compiti: entrare nel programma, ottenere la certificazione, gestire i clienti e le loro licenze di valutazione, e registrare trattative e creare offerte. Chi appartiene sia al programma sia a un account normale ne sceglie uno all'accesso e può cambiare dalla barra laterale. Un account esterno al programma vede un avviso che indica che serve l'accesso partner.

Ogni sezione qui sotto corrisponde a una pagina, con la sua funzione e le azioni principali.

## Accetta l'invito partner

La pagina **/account/partner/invite/accept** completa l'invito a entrare in un'organizzazione partner. Il link nell'e-mail di invito contiene un token, e aprirlo inserisce nel programma e continua verso il portale. Un link senza token, scaduto o già usato mostra una spiegazione, e un amministratore partner può inviare un nuovo invito.

## Dashboard partner

La dashboard, su **/account/partner**, riassume la posizione del partner: avanzamento verso il livello successivo con i relativi requisiti, un avviso quando i certificati scadono entro 30 giorni, le trattative recenti, i traguardi ottenuti e la serie di esercitazioni in corso. È il punto di partenza per decidere cosa fare dopo, per esempio rinnovare un certificato per mantenere un livello.

## Team partner

La pagina del team, su **/account/partner/team**, elenca i membri dell'organizzazione partner e i suoi inviti in sospeso. Gli amministratori partner possono usare **Invita membro** (tramite e-mail di lavoro), **Rimuovi** un membro e **Annulla** un invito. Gli altri membri vedono solo l'elenco.

## Profilo pubblico

La pagina del profilo, su **/account/partner/profile**, controlla la scheda dell'azienda nell'elenco pubblico Trova un partner. L'inserimento è facoltativo. I campi sono nome visualizzato, descrizione, URL del logo, paesi serviti, lingue e servizi, e **Salva scheda** li memorizza. Un amministratore approva ogni scheda, e la modifica di qualsiasi campo pubblico la rimanda in approvazione. Solo un amministratore partner può modificare.

## Programma di studio

La pagina di studio, su **/account/partner/study**, elenca i percorsi vendite, tecnico e clustering, ciascuno una sequenza di moduli. È la strada verso la certificazione: prima si completano i moduli di un percorso, poi **Sostieni l'esame** diventa il passo successivo. Ogni modulo mostra i progressi, e un percorso senza moduli pubblicati lo segnala.

## Modulo di studio

La pagina di un modulo, su **/account/partner/study/:track/:moduleId**, contiene il contenuto della lezione e le sue attività interattive. **Segna come completato** si sblocca dopo aver provato tutte le attività, e Precedente e Successivo permettono di scorrere il percorso.

## Esercizio quotidiano

L'esercizio, su **/account/partner/drill**, consiste in cinque domande rapide al giorno che mantengono fresca la conoscenza del prodotto. Non c'è un timer e una risposta sbagliata non costa nulla. Ogni risposta mostra una spiegazione, e il riepilogo indica il punteggio e le serie attuale e più lunga. Quando l'esercizio del giorno è completato, la pagina invita a tornare domani.

## Esame di certificazione

La pagina dell'esame, su **/account/partner/exam/:track**, svolge l'esame di un percorso: 20 domande in 30 minuti, con 17 risposte corrette necessarie per superarlo. **Inizia l'esame** avvia il timer e **Invia l'esame** lo valuta. La vista del risultato mostra il punteggio e consiglia i moduli da rivedere dopo un esito negativo. Il superamento rilascia un certificato.

## Certificati

La pagina dei certificati, su **/account/partner/certificates**, elenca i certificati ottenuti con numero, titolare, percorso, date di rilascio e scadenza e stato. **Scarica PDF** salva il certificato e **Copia link di verifica** fornisce un link che chiunque può aprire nella pagina di verifica. Le date di rinnovo determinano gli avvisi di livello nella dashboard.

## Verifica un certificato

La pagina pubblica **/account/verify** controlla il numero di un certificato, e un link nella forma **/account/verify/:certificateNumber** apre direttamente il risultato. Non richiede accesso e mostra titolare, percorso, programma, stato, data di rilascio e data di scadenza, oppure indica che il numero non è stato trovato. È pensata per il cliente che vuole una prova che un partner sia certificato.

## Supporto alle vendite

L'indice del supporto alle vendite, su **/account/partner/enablement**, raccoglie spunti e guide per presentare e vendere Rediacc: cos'è Rediacc, un elevator pitch, le funzionalità principali, una guida al primo incontro, la gestione delle obiezioni, il posizionamento rispetto alla concorrenza, un selettore di soluzioni, prodotto contro servizi e una spiegazione dei prezzi.

## Pagina di supporto alle vendite

Una guida su **/account/partner/enablement/:slug** mostra per intero uno di questi argomenti, con un link di ritorno all'indice. Uno slug sconosciuto mostra un avviso di pagina non trovata.

## Clienti

La pagina dei clienti, su **/account/partner/customers**, elenca le organizzazioni gestite dal partner, con ricerca per azienda o contatto. **Aggiungi cliente** richiede l'azienda, il nome di un contatto e un'e-mail di contatto facoltativa. L'aggiunta di un cliente non invia alcuna e-mail: il contatto riceve un link di accesso quando viene emessa la prima offerta. Un cliente appartiene a un solo partner, e un'e-mail di contatto mancante può essere aggiunta una volta dall'elenco.

## Dettaglio cliente

La pagina **/account/partner/customers/:id** mostra i dati di contatto di un cliente e le sue licenze di valutazione. **Invia link di accesso** invia al cliente un link di accesso via e-mail. **Emetti licenza di valutazione** crea una licenza di valutazione per un numero di giorni a scelta, fino a un massimo, con una sola licenza attiva per cliente e un limite sulle licenze simultanee. Ogni licenza può essere scaricata, inviata di nuovo al cliente via e-mail o revocata, il che termina l'accesso del cliente. Il cliente le vede nella scheda Prove descritta in [Abbonamento e licenze](/it/docs/subscription-licensing).

## Trattative

La pagina delle trattative, su **/account/partner/deals**, elenca le trattative registrate con numero, cliente, valore, stato e finestra di protezione, filtrabili per stato e ricercabili per cliente o numero. La registrazione di una trattativa protegge il margine del partner su un'opportunità per 90 giorni dopo l'approvazione.

## Registra una trattativa

Il modulo **/account/partner/deals/new** invia un'opportunità in approvazione. Richiede un cliente esistente o nuovo (azienda e dominio), valore e valuta, una data di chiusura prevista ad almeno un certo numero di giorni di distanza e una descrizione. I rinnovi non possono essere registrati come nuove trattative.

## Dettaglio trattativa

La pagina **/account/partner/deals/:id** mostra la descrizione di una trattativa, la timeline degli stati, la finestra di protezione e le offerte collegate. Finché la trattativa è approvata e dentro la finestra di protezione, lo sconto per trattativa registrata si applica alle offerte collegate. **Segna come vinta** e **Segna come persa** registrano l'esito, e solo finché la finestra di protezione è ancora aperta.

## Offerte

La pagina delle offerte, su **/account/partner/offers**, elenca le proposte ai clienti con numero di preventivo, stato e ultimo aggiornamento. **Nuova offerta** richiede un nome dell'offerta e un cliente. Ogni riga può essere aperta, duplicata, archiviata una volta emessa o eliminata finché è una bozza.

## Configuratore offerte

Il configuratore, su **/account/partner/offers/:id**, imposta un'offerta una sezione alla volta: configurazione, capacità, funzionalità, formazione, supporto, migrazione, ripristino, sicurezza, sblocchi e sconto. L'indirizzo `/account/partner/offers/:id/:section` apre una sezione specifica. Le modifiche si salvano automaticamente, e nella sezione dello sconto si può collegare una trattativa registrata. **Emetti preventivo** congela un'istantanea, assegna un numero di preventivo e rende l'offerta di sola lettura.

## Proposta di offerta

La proposta, su **/account/partner/offers/:id/proposal**, è la versione dell'offerta destinata al cliente. **Scarica PDF** produce il documento da inviare, e **Torna al configuratore** riporta al configuratore.
