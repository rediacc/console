---
title: Amministrazione dei partner
description: Come gli amministratori root gestiscono partner, candidature, deal, preventivi, certificati, esami e licenze di test.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: it
sourceHash: "71e49d883362ae99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Amministrazione dei partner

Queste pagine riservate al root, sotto **/account/admin**, gestiscono il programma partner. Il lato partner è descritto nel [Portale partner](/it/docs/partner-portal).

## Partner e candidature

| Pagina | Percorso | Uso |
|---|---|---|
| Partners | `/account/admin/partners` | Elenco dei partner attivi con azienda, livello e data di ingresso. Filtra per livello e stato |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, sospensione e riattivazione, approvazione della scheda nella directory pubblica, deroga ai limiti delle licenze di test, checklist di conformità, membri, certificati e deal |
| Applications | `/account/admin/partner-applications` | Coda delle richieste di adesione. **Review** mostra i dettagli. **Approve** crea l'organizzazione del partner e invia per email un link di accesso. **Reject** richiede un motivo che il candidato vede |

Il livello effettivo torna a Registered quando un partner Silver o superiore non ha due certificati validi.

Un partner raggiunge un livello superiore con gli ordini pagati degli ultimi 12 mesi e con certificati validi. L'elenco e la pagina del partner mostrano chi ha raggiunto un livello e chi è sotto l'importo del proprio. Decide una persona. Un livello superiore a quello raggiunto richiede un motivo, e un livello inferiore inizia solo dopo il preavviso dell'accordo di rivendita. Il partner riceve un'email e mantiene il livello se raggiunge di nuovo l'importo prima di quel giorno.

## Deal e preventivi

| Pagina | Percorso | Uso |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Coda dei deal registrati. Un dominio registrato da più di un partner è segnalato come conflitto. **Approve** avvia la finestra di protezione di 90 giorni. **Reject** richiede un motivo. Un preventivo emesso mostra lo stato della concessione, con **Grant manually** dove serve. L'approvazione è rifiutata finché un'altra registrazione riserva il cliente. |
| Quotes | `/account/admin/partner-quotes` | Preventivi emessi di tutti i partner con validità e stato. Il prezzo per il cliente e il margine del partner non vengono mai mostrati. Il cliente compare solo con un deal registrato. Filtra per partner e per concessione della licenza avvenuta o meno |
| Quote detail | `/account/admin/partner-quotes/:id` | Che cosa ordina il partner e quanto paga a Rediacc, deal collegato e cliente. Senza un deal registrato il nome del cliente si apre solo dopo aver indicato un motivo, che viene registrato |

Nel dettaglio del preventivo, **Record payment and grant license** porta l'abbonamento del cliente all'edizione quotata una volta arrivato il pagamento. La concessione non può essere annullata e una licenza di test attiva viene sostituita.

## Servizi inclusi

La pagina del preventivo, `/account/admin/partner-quotes/:id`, elenca i servizi inclusi. Rediacc li fornisce oppure concorda un compenso fisso con un partner certificato:

1. Rispondi alla richiesta di un partner, oppure scegli un partner e seleziona **Chiedi a questo partner**. L'altra parte deve accettare.
2. Quando il cliente ha confermato la prestazione per iscritto, seleziona **Il cliente ha confermato** e registra il giorno e dove si trova la conferma.
3. Quando la fattura del partner è stata pagata in banca, seleziona **Fattura pagata** e registra il giorno e il riferimento bancario. Il portale non invia denaro.

**Ritira** chiude l'accordo quando un partner non fornisce il servizio. In quel caso lo fornisce Rediacc oppure si chiede a un altro partner. Richieste, fatture da pagare e prestazioni in ritardo sono in cima a `/account/admin/partner-quotes`.

## Certificazione

| Pagina | Percorso | Uso |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Crea e modifica le domande d'esame per percorso, argomento e difficoltà, con opzioni, risposta corretta e spiegazione. **Deactivate** toglie una domanda dai nuovi esami e mantiene consultabili i tentativi precedenti |
| Certificates | `/account/admin/certificates` | Certificazioni di tutti i partner, filtrabili per partner. **Revoke** ritira subito un certificato |
| Catalog versions | `/account/admin/catalog-versions` | Cataloghi dell'offer builder pubblicati. **View** mostra una versione. Per pubblicarne una nuova si incolla il relativo JSON, che viene convalidato prima del salvataggio |

## Supervisione delle licenze di test

La pagina **/account/admin/evals** elenca le licenze di test emesse dai partner, con partner, cliente, piano e date di emissione e scadenza. Filtra per stato e per licenze in scadenza entro sette giorni. **Revoke** termina una licenza di test, sospende l'abbonamento del cliente e libera uno dei posti del partner per le licenze di test.

## Gestione del programma partner

La pagina **/account/admin/partner-program** gestisce il programma di segnalazione e il ruolo di agente di vendita. Ha schede per i casi di oggi, partner, agenti, denaro, impostazioni, interruttori e accordi. Ogni parte è spenta finché l'operatore non la accende, e una scheda indica quale interruttore serve.

## Elenco di oggi

La scheda **Today** elenca i casi che attendono una persona. Ogni decisione richiede un motivo, che il partner può leggere in caso di no. A un richiedente respinto si può consentire di ripresentare la richiesta.

| Caso | Decisione |
|---|---|
| Vuole aderire | Approvare o respingere un'azienda |
| Primo pagamento | Un controllo su ogni partner prima del primo versamento |
| Candidato agente | Invitare al colloquio o respingere |
| Risposte annuali dell'agente | Accettarle o registrare che non sono accettate |
| Sospendere un partner | Sospendere o mantenere attivo |
| Pagamento trattenuto | Sbloccarlo o continuare a trattenerlo |
| Domanda su un rendiconto | Ha ragione il partner, oppure il rendiconto è corretto. L'importo del rendiconto viene pagato puntualmente in ogni caso |
| Opposizione a una fattura | Registrare chi aveva ragione. Il documento non è più una fattura, il partner invia la propria e l'importo viene comunque pagato |
| IVA non chiara o numero UE di piccola impresa | Chiarire il dato mancante o controllare il numero |
| Saldo sotto zero | Chiedere il denaro al partner o detrarlo dalle commissioni successive |
| Premio per un invito | Concederlo o no, quando i due account si sono registrati dallo stesso indirizzo internet |
| Un agente segnala un cliente | Contare o no il cliente per l'agente. Se un altro partner ha il cliente, sentire prima entrambi e scegliere la quota |
| Una pausa sta per finire | Terminare la pausa o lasciarla continuare per ora |
| Conflitto di interessi | Parlare con il partner, poi consentire la commissione o trattenere il denaro |
| Vive soprattutto di Rediacc | Registrare se l'accordo è ancora adatto. Il partner non perde alcuna commissione |
| Pagamento o rimborso del cliente di un partner | Registrare se qualcosa non va. Non succede altro in automatico |
| Obbligo di un paese | Registrarlo come fatto o non risolto. Nessun pagamento aspetta per questo |
| Trasferimento o fatti cambiati | Accettare i nuovi paesi e le risposte o lasciare quelli di prima. Nulla finisce da solo |
| Di chi è il conto bancario? | Consentire i pagamenti sul conto o chiederne un altro. Prima della decisione non vi arriva denaro |

## Partner del programma e agenti

La scheda **Partners** elenca i partner con ruolo, stato, versione dell'accordo, presentazioni e commissioni non ancora pagate, e mostra il limite di partner attivi. Ogni riga offre **Suspend**, **End the suspension**, **End the agreement** e **A customer forgot the code**. Il link di un partner sospeso non conta nuovi clienti, e il denaro già maturato viene comunque pagato. Togliendo una sospensione si possono accreditare le registrazioni fatte durante la pausa. Un accordo termina dopo il preavviso, anche per un recesso arrivato per lettera o email, oppure subito per un motivo grave. Un codice dimenticato è accreditato dal giorno della registrazione, quindi conviene chiedere prima al cliente chi lo ha portato. Una sospensione ha una durata massima, e un caso nella scheda **Today** lo ricorda prima della scadenza.

La scheda **Agents** mostra le candidature e le risposte. Una scheda mostra che cosa è stato controllato: da 10 dipendenti e senza punti aperti manca un clic; da 3 a 9 vengono prima i punti aperti. Decide sempre una persona. **Invite** invia l'invito solo quando la riserva copre quanto può essere dovuto alla fine del contratto.

## Denaro e riserva

La scheda **Money** registra i pagamenti e non ne invia. Prima si effettua il bonifico in banca, poi **Mark as paid** registra la data e il riferimento bancario. Lì si può mostrare il conto bancario, e ogni consultazione viene registrata. Un conto cambiato si verifica con il partner tramite un numero di telefono o un indirizzo già noti. **Recorded by mistake** annulla una registrazione solo se il denaro non ha lasciato la banca, e non più dopo l'emissione di un rendiconto successivo. **Correct an amount** e **Count a customer of another region for a partner** aggiungono una riga al prossimo rendiconto del partner. La scheda elenca anche le fatture pagate a cui manca un dato per la commissione, e i premi per aver invitato un amico, che si possono ritirare. La riserva per gli agenti mostra quanto è accantonato, necessario e libero, e la voce si registra dopo aver spostato il denaro. Con l'ID di un cliente, la scheda mostra anche il suo link di invito. Il link si può disattivare dopo una violazione delle condizioni e poi riattivare. Un caso deciso si può segnare come controverso e viene conservato finché il segno non è tolto.

L'importo in euro è quello del rendiconto, al suo cambio della Banca centrale europea. Il cambio viene letto ogni giorno, e se manca si può inserire a mano. **Hold** trattiene un pagamento, e il partner legge il motivo. La scheda mostra anche il denaro che è stato chiesto indietro ai partner e le commissioni a partner all'estero per la dichiarazione IVA. Un rimborso a un cliente si registra nella [pagina delle fatture](/it/docs/admin-portal#invoices), e la commissione si adegua da sola.

I pagamenti vanno solo su un conto intestato al partner o alla sua società. Se l’intestatario non è nessuno dei nomi che conosciamo, i pagamenti aspettano finché non decide il caso **Di chi è il conto bancario?** nella scheda **Oggi**. Un conto precedente su cui si è già pagato resta utilizzabile. Anche lo stesso conto presso due partner apre un caso, e nessuno dei due viene a sapere dell’altro. Il primo pagamento su un conto nuovo aspetta fino a sette giorni, al più tardi fino al giorno della scadenza, ma sempre almeno due giorni dalla modifica, e richiede una telefonata al partner, annotata nella scheda. Fino ad allora il nuovo conto non viene mostrato.

## Impostazioni del programma

La scheda **Settings** carica prima la versione 1 dalle condizioni scritte. I paesi di cui sono state lette le regole vi sono aperti, ciascuno con le sue condizioni. Ogni modifica successiva è una nuova versione che parte subito o in una data futura, e lo storico conserva le precedenti. Quanto già maturato non cambia. Un paese si apre dopo aver letto le sue regole nel testo ufficiale, con data, lettore, link e chi può aderire. Un partner mantiene le impostazioni riportate dalla versione dell'accordo che ha firmato. Nuovi importi o preavvisi arrivano ai partner solo con un nuovo accordo, e la scheda **Agreements** avvisa finché impostazioni e testo pubblicato differiscono.

## Interruttori

Prima di accendere compare ciò che deve essere pronto. Lo spegnimento ha effetto immediato e non cancella nulla. Qui si può anche mettere in pausa la classifica. Uno storico nella stessa scheda mostra chi ha acceso o spento ogni parte. Finché la classifica è accesa, la scheda elenca anche i nomi che i partner hanno accettato di mostrare. **Take back** toglie subito un nome, per esempio uno che appartiene a un'altra azienda. Il partner legge il motivo, compare come "Partner" e può scegliere un altro nome.

| Interruttore | Cosa apre |
|---|---|
| Joining | Richieste di partner di segnalazione |
| Signing | Firme degli accordi |
| Sales agents | Candidature, inviti e contratti degli agenti |
| Reseller agreement | L'accordo che i rivenditori leggono e firmano nel portale |
| Calculators | Il calcolatore dei compensi |
| Recording earnings | Commissioni registrate quando i clienti pagano |
| Payouts | Rendiconti e pagamenti |
| Invite a friend | Invita e guadagna per i clienti |
| Interviews | Colloqui degli agenti |
| Leaderboard | Il confronto tra partner |
| Partner chat | La chat IA per i partner |

## Accordi

La scheda **Agreements** aggiunge un testo come bozza e lo pubblica dopo la lettura. Un testo pubblicato non cambia mai, e una nuova versione può richiedere una nuova firma. Gli accordi di segnalazione sono firmati automaticamente per Rediacc. Quelli degli agenti si firmano a mano dopo l'agente. I file firmati si possono scaricare, e si può archiviare una copia di un servizio di firma esterno. Una bozza riporta nel suo allegato gli importi e i termini di una versione delle impostazioni. Ogni versione ha un testo inglese e uno tedesco con le stesse sezioni numerate, e il PDF firmato li contiene entrambi. Fa fede il testo inglese, e un partner può fare affidamento su quello tedesco dove gli è più favorevole.

## Colloqui degli agenti

La pagina **/account/admin/partner-program/interviews** elenca i colloqui con candidato, data, a voce o scritto, e stato. La vista di dettaglio mostra le risposte sotto ogni domanda con citazioni, le domande senza risposta e l'intera conversazione. Un'IA si limita a ordinare le parole e non dà punteggi. Una persona approva o respinge con un motivo che il candidato vede.

## Correlati

- [Portale di amministrazione](/it/docs/admin-portal)
- [Portale partner](/it/docs/partner-portal)
