---
title: Portale partner
description: "Le pagine dei partner rivenditori, il programma di segnalazione, l'area degli agenti di vendita, i guadagni e la classifica."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: it
sourceHash: "4b54a5a125460a9c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portale partner

Il portale partner è la parte del portale web riservata ai membri del programma partner di Rediacc, sotto **/account/partner**. Copre l'ingresso nel programma, la certificazione, la gestione di clienti e licenze di test, la registrazione dei deal e la costruzione delle offerte. Chi appartiene sia al programma sia a un account normale ne sceglie uno all'accesso e può cambiare dalla barra laterale. Un account esterno al programma vede un avviso che indica che serve l'accesso partner. Clienti, deal e offerte sono descritti in [Clienti, deal e offerte dei partner](/it/docs/partner-portal-customers).

Il programma di segnalazione e il ruolo di agente di vendita hanno pagine proprie sotto **/account/partner-program**, descritte a partire da [Aderire al programma di segnalazione](#join-the-referral-program). Queste pagine compaiono quando il programma è aperto.

## Entrare nel programma

1. Apri il link nell'email di invito. Porta a **/account/partner/invite/accept**.
2. Il link ti unisce all'organizzazione partner e prosegue verso il portale.

Un link senza il suo token, scaduto o già usato mostra una spiegazione. Un amministratore partner può inviare un nuovo invito. Questo invito riguarda il programma rivenditori. Al programma di segnalazione si aderisce direttamente nel portale.

## Dashboard, team e profilo

| Pagina | Percorso | Uso |
|---|---|---|
| Dashboard | `/account/partner` | Avanzamento di livello con i requisiti del livello successivo, un avviso quando i certificati scadono entro 30 giorni, deal recenti, traguardi e serie di allenamenti |
| Team | `/account/partner/team` | Membri e inviti in sospeso. Gli admin partner possono **Invita membro** con l'email di lavoro, **Rimuovi** un membro e **Annulla** un invito. Gli altri membri vedono solo l'elenco |
| Public profile | `/account/partner/profile` | La scheda nella directory pubblica Find a partner. L'inserimento è facoltativo. Campi: nome visualizzato, descrizione, URL del logo, Paesi, lingue e servizi. **Salva scheda** li memorizza |
| Agreement | `/account/partner/agreement` | L'accordo di rivendita in inglese e tedesco, da leggere, firmare e scaricare. La pagina compare quando Rediacc la apre. Può firmare solo il proprietario o un amministratore dell'organizzazione, e nulla si ferma senza firma |

Un amministratore approva ogni scheda, e la modifica di qualsiasi campo pubblico la rimanda in approvazione. Solo un admin partner può modificare.

## Ottenere la certificazione

1. Apri **/account/partner/study**. Tre percorsi (vendite, tecnico e clustering) sono sequenze di moduli.
2. Apri un modulo. La sua lezione contiene attività interattive, e **Segna come completato** si sblocca dopo che ogni attività è stata provata.
3. Quando i moduli di un percorso sono completati, il passo successivo è **Sostieni l'esame**.
4. Apri **/account/partner/exam/:track** e seleziona **Inizia l'esame**. L'esame ha 20 domande in 30 minuti. **Invia esame** lo valuta.
5. Un punteggio di 10 o più è superato e rilascia un certificato standard. Un punteggio di 17 o più rilascia il certificato Pro. Dopo un esito negativo, la vista del risultato consiglia i moduli da rivedere.

L'allenamento giornaliero su **/account/partner/drill** consiste in cinque domande al giorno senza timer. Una risposta sbagliata non costa nulla, ogni risposta mostra una spiegazione e il riepilogo mostra la serie attuale e quella più lunga.

## Certificati

La pagina su **/account/partner/certificates** elenca i certificati con numero, titolare, percorso, date e stato. **Scarica PDF** ne salva uno, e **Copia link di verifica** fornisce un link che chiunque può aprire. Le date di rinnovo determinano gli avvisi della dashboard.

La pagina pubblica su **/account/verify** controlla il numero di un certificato, e **/account/verify/:certificateNumber** apre direttamente il risultato. Non serve alcun accesso. Mostra titolare, percorso, programma, stato e date, oppure indica che il numero non è stato trovato.

## Supporto alle vendite

L'indice su **/account/partner/enablement** raccoglie argomenti di discussione e guide: cos'è Rediacc, un elevator pitch, le funzionalità principali, una guida al primo incontro, la gestione delle obiezioni, il posizionamento competitivo, un selettore di soluzioni, prodotto contro servizi e una spiegazione dei prezzi. Ogni argomento si apre su **/account/partner/enablement/:slug**.

## Aderire al programma di segnalazione

Quando il programma è aperto, un'organizzazione può diventare partner di segnalazione su **/account/partner-program/join**. Può candidarsi solo un proprietario o un amministratore dell'organizzazione. La pagina guida in cinque passi:

1. **Paese**: dove è registrata l'attività e da quale paese si svolge principalmente il lavoro come partner, e il tipo di attività, lavoratore autonomo o azienda. Entrambi i paesi devono essere aperti. La pagina segnala quando uno non lo è, e in quel caso non viene salvato nulla. Alcuni paesi chiedono una conferma o un numero di iscrizione. La pagina mostra che cosa vale lì, e le risposte diventano parte dell'accordo.
2. **Azienda**: nome, sito web e partita IVA o numero di registrazione.
3. `Cosa guadagni`: la tabella delle commissioni, il bonus, il tetto e le regole in una pagina, con gli importi in vigore.
4. **Regole**: cinque brevi domande, ripetibili quante volte serve.
5. **Accordo**: nome, ruolo e conferma del potere di firma. Il portale può prima chiedere una verifica dell'identità.

L'accordo ha un testo inglese e uno tedesco, e un selettore mostra l'uno o l'altro. I due si firmano insieme e stanno in un unico PDF. Fa fede il testo inglese. Dove il testo tedesco è più favorevole al partner, il partner può farvi affidamento. Accanto alla firma c'è una domanda che non fa parte dell'accordo: se la [classifica](#leaderboard-and-leaving-it) può mostrare un nome. Nulla è scelto in anticipo, e si può firmare sia con Sì sia con No.

Una richiesta può restare in attesa, per esempio dell'esame di una persona, di un posto libero o della verifica IVA. La pagina indica il motivo e il passo successivo. Una richiesta respinta mostra quanto scritto da chi l'ha esaminata e quando è possibile ripresentarla. Dopo la firma, una pagina di benvenuto mostra il link e il codice personali e offre l'accordo firmato. Un partner il cui accordo è terminato può aderire di nuovo dalla pagina iniziale. I controlli si ripetono e, quando Rediacc ha chiuso l'accordo precedente o la storia richiede un esame, decide prima una persona.

## Pagina partner e link

La pagina **/account/partner-program** è la home di un partner di segnalazione. Mostra il link e il codice personali con pulsanti per copiarli, e un messaggio pronto che dice apertamente che chi lo invia viene pagato. Il partner lo dichiara ovunque condivida link o codice, e non invia email a freddo né fa telefonate a freddo. Solo un proprietario o un admin dell'organizzazione vede questa pagina. Commissioni, preavviso e regole di pagamento derivano dalla versione firmata dell'accordo, quindi i nuovi importi valgono per un partner solo dopo una nuova firma. Un avviso chiede quella firma, e le copie firmate si scaricano qui.

Un'azienda conta quando si registra tramite il link o inserisce il codice nella pagina dell'abbonamento. Il codice è accettato entro il termine lì indicato, contato dalla prima registrazione di quell'azienda, e solo prima del suo primo pagamento. Un'azienda conta come un solo cliente, anche con più account, per esempio con lo stesso proprietario, lo stesso dominio email aziendale o la stessa partita IVA. Quando due partner presentano la stessa azienda, conta la presentazione precedente. Il cliente vede un avviso che nomina il partner. L'elenco delle presentazioni mostra uno stato e la commissione maturata, senza dati privati del cliente.

| Stato | Significato |
|---|---|
| Registrato | Il cliente ha un account. Nulla è ancora maturato |
| Ha acquistato | C'è un ordine. La commissione segue il pagamento |
| In pagamento | Il cliente paga a rate e la commissione cresce a ogni pagamento |
| Pagato | Il cliente ha pagato |
| Non conteggiata | Nessuna commissione. La riga indica il motivo, per esempio che un altro partner è arrivato prima |

Un account partner sospeso o chiuso conserva il suo elenco, e la pagina spiega cosa cambia per il link.

Alcune presentazioni non possono dare una commissione, perché il partner ha anche un dovere verso il cliente. Prima del primo pagamento la pagina pone quindi alcune domande, per esempio se il partner decide sull'acquisto presso un cliente o lo consiglia a pagamento. Un sì non è un'accusa. Una persona lo esamina e ne parla con il partner. Se qualcosa cambia, si può rispondere di nuovo. Una volta l'anno la pagina chiede anche se la maggior parte dei ricavi dell'attività viene da Rediacc. Per quella risposta non si perde alcuna commissione.

## Guadagni e rendiconti

La pagina **/account/partner-program/earnings** mostra quanto maturato, quanto va nel prossimo rendiconto, quanto è riportato e quanto pagato, con la data del prossimo rendiconto. C'è un rendiconto per ogni mese, e il denaro arriva al più tardi l'ultimo giorno del mese successivo. Ogni rendiconto si può visualizzare o scaricare in PDF, e una correzione vi compare con il motivo.

Le commissioni sono calcolate in dollari statunitensi e pagate in euro. Il rendiconto usa l'ultimo cambio della Banca centrale europea prima della sua data. Dopo, l'importo in euro non cambia più.

Per un partner di segnalazione, un importo inferiore al pagamento minimo indicato nella pagina viene riportato e non va perso. Viene pagato almeno una volta l'anno, con il rendiconto di dicembre, oppure con il prossimo rendiconto se il partner lo chiede nella pagina. Un agente commerciale non ha un importo minimo.

Quando un cliente riceve un rimborso, la commissione di un partner di segnalazione può diminuire. Per un cliente non supera mai una quota fissa del denaro che Rediacc trattiene. L'accordo indica questa quota, e un piccolo rimborso spesso non cambia nulla. Il rendiconto mostra quanto è stato ricevuto, restituito e trattenuto, e il massimo che la commissione può allora raggiungere. La commissione di un agente commerciale diminuisce solo quando il motivo del rimborso non dipendeva da Rediacc.

Ogni rendiconto è anche la fattura, a meno che il partner scelga **Voglio inviare le mie fatture**. Dal rendiconto successivo il partner invia allora una fattura in PDF a contact@rediacc.com e ne inserisce il numero nella pagina del rendiconto. Il pagamento aspetta quel numero.

**C'è un errore** su un rendiconto invia un breve messaggio a una persona, fino alla data lì indicata, anche dopo il pagamento. Non ferma il pagamento dell'importo del rendiconto. Solo la parte in questione attende la risposta.

**Mi oppongo alla fattura** è un'altra cosa, e non serve per un importo sbagliato. La legge permette al partner di opporsi al rendiconto come fattura. Il documento smette allora subito di essere una fattura, e nella pagina non si può tornare indietro. L'importo viene comunque pagato. Il partner emette una propria fattura e ne inserisce il numero nella pagina del rendiconto.

## Dati fiscali e di pagamento

Una scheda nella pagina dei guadagni contiene la denominazione legale, l'indirizzo e il paese, la partita IVA o il codice fiscale, se viene applicata l'IVA, l'intestatario del conto, l'IBAN e un BIC facoltativo. Per ricevere un pagamento i dati devono essere completi. Il salvataggio richiede una verifica dell'identità. Poi si vedono solo gli ultimi quattro caratteri del numero fiscale e dell'IBAN, e un campo vuoto conserva il valore salvato. Ogni modifica del conto bancario o del suo intestatario invia anche un'email ai proprietari e agli admin dell'organizzazione.

Il conto bancario deve essere intestato al partner o alla sua società. Un conto intestato ad altri viene prima esaminato da una persona di Rediacc, e il partner riceve un’e-mail. Il denaro resta del partner. Il primo pagamento su un conto nuovo aspetta almeno due giorni e al massimo sette, e prima Rediacc telefona al partner. Questo protegge il denaro del partner.

## Calcolatore

La pagina **/account/partner-program/calculator** mostra quanto rende un ordine. Si indicano piano, numero di licenze, fatturazione mensile o annuale e uno sconto facoltativo. Il risultato dà il prezzo del primo anno, la commissione e il massimo che l'ordine può rendere. Il partner di segnalazione vede anche gli scaglioni del bonus. Chi ha entrambi i ruoli sceglie quale vedere. I rivenditori calcolano le offerte nel generatore di offerte. Un partner che ha firmato vede gli importi della versione firmata. Un ordine grande di un cliente presentato è venduto direttamente da Rediacc e rende la commissione più alta, a meno che un rivenditore abbia registrato prima quel cliente.

## Agenti di vendita

Si diventa agente di vendita su invito. La pagina **/account/partner-program/agent** mostra il passo corrente:

1. **Candidarsi** indicando il numero di dipendenti e dove si può vedere, la strada (partner di segnalazione i cui clienti hanno pagato, oppure azienda affermata), i due paesi con le loro domande, i dati della società, alcune domande sull'esperienza e le referenze. Gli agenti sono società con almeno 3 dipendenti. Un'attività più piccola vede la strada verso il programma di segnalazione, e non viene salvato nulla. Ogni candidatura è letta da una persona.
2. Sostenere il [colloquio](#agent-interview).
3. Accettare l'invito entro la data indicata, leggendo e firmando il contratto. Poi firma Rediacc e il PDF si può scaricare. Le due lingue e la domanda sul nome funzionano come nel [programma di segnalazione](#join-the-referral-program).

Un agente attivo trova una scheda con link e codice personali, i guadagni, i link a rendiconti e calcolatore, i clienti, il materiale da leggere prima di parlare con i clienti e il contratto. Le copie firmate si possono scaricare. Una volta l'anno una breve dichiarazione conferma che il lavoro resta indipendente. Una nuova versione del contratto viene proposta per lettura e firma.

A volte un cliente arriva grazie al lavoro di un agente, ma senza link né codice, oppure hanno contribuito anche altri. L'agente può segnalare questo cliente nella stessa pagina, anche dopo la fine del contratto. Vengono chiesti il nome, l'email dell'account, il giorno del primo contatto e che cosa ha fatto l'agente. Prima di inviare la segnalazione, l'agente avvisa il contatto presso il cliente. Una persona decide e indica il motivo. Se un altro partner ha il cliente, l'agente può ricevere una quota.

## Colloquio per agenti

La pagina **/account/partner-program/interview** è per un candidato invitato, e la pagina agente vi rimanda. Un benvenuto spiega cosa accadrà, e prima di ogni domanda c'è un testo di consenso. Le risposte possono essere a voce o scritte. Entrambe le modalità usano le stesse domande e valgono allo stesso modo.

Nel colloquio a voce parla un'IA, non una persona. Prima si prova il microfono, e il colloquio si può interrompere in qualsiasi momento e proseguire per iscritto. La bozza scritta si salva durante la digitazione, e le risposte inviate non si possono modificare.

Una persona legge le risposte e decide. Non c'è alcun punteggio. Le risposte sono conservate come testo fino alla data mostrata nella pagina, e l'audio non viene conservato. La stessa pagina permette di scaricarle o cancellarle. Se la candidatura non è ancora decisa, torna a una persona, che può invitare il candidato a un nuovo colloquio. Dopo un colloquio a voce, il candidato può leggere il testo trascritto e indicare che cosa è sbagliato, fino alla decisione.

## Preavviso di recesso

Ciascuna parte può porre fine a un accordo firmato. Un proprietario o un admin dà il preavviso nel portale con **Dai il preavviso**, nella home di segnalazione o nella pagina agente. Il portale mostra prima la data di fine e può chiedere una verifica dell'identità. Vale anche il recesso per lettera o email, che una persona di Rediacc registra. Fino alla data di fine tutto continua come prima. Il preavviso e le regole successive si trovano nell'accordo, che resta disponibile in PDF. Un agente commerciale che dà il preavviso può perdere un pagamento a fine contratto, quindi conviene leggere prima quella sezione.

Dopo la fine, link e codice non contano più nuovi clienti, l'elenco delle presentazioni resta visibile e le commissioni maturate restano. Si può tornare più avanti, e a volte decide prima una persona.

Un account non si può chiudere finché ha un accordo in corso, gli è dovuto denaro o un cliente presentato può ancora generare una commissione. Finito un accordo di segnalazione, il proprietario può aspettare quelle commissioni oppure rinunciarvi e chiudere subito l'account. La rinuncia non si può annullare. Alla commissione di un agente di vendita non si può rinunciare, quindi quell'account resta aperto finché può ancora maturare una commissione.

## Classifica e come uscirne

La pagina **/account/partner-program/leaderboard** mostra i propri progressi e i badge. Quando partecipano abbastanza partner, aggiunge un confronto, poi traguardi comuni e più avanti i primi dieci partner, ognuno con una fascia di clienti. Un nome compare solo se il partner ha detto sì. Gli altri compaiono come "Partner". Questo elenco parte solo dopo un preavviso con anteprima. La pagina non mostra mai denaro né chi sono i clienti.

La domanda sul nome arriva alla firma. Il partner sceglie il nome da mostrare, che può essere diverso da quello dell'azienda. La risposta si può cambiare in questa pagina in qualsiasi momento con un clic, e non cambia nulla dell'accordo né del compenso. Una persona di Rediacc può ritirare un nome, per esempio se appartiene a un'altra azienda. La pagina mostra allora il motivo, e il partner può scegliere un altro nome.

**Esci dalla classifica** toglie un partner da ciò che vedono gli altri, subito e in qualsiasi momento. Contratto e commissioni restano invariati, e **Rientra** fa rientrare.

## Chat partner

Nella pagina **/account/partner-program/chat** un'IA risponde a domande sul prodotto e sul programma partner in base alla documentazione pubblica e alle guide di vendita, con link alle fonti. Può sbagliare, quindi conviene controllare le pagine collegate. Le domande funzionano meglio in inglese. Nomi di clienti e segreti non vanno nella chat, e la pagina spiega come viene trattato il testo. La chat è per i partner attivi.

## Invita e guadagna

La pagina **/account/refer** è per i clienti aziendali. Un partner attivo condivide invece il proprio link partner. È descritta in [Abbonamento e licenze](/it/docs/subscription-licensing#refer-and-earn).

## Correlati

- [Clienti, deal e offerte dei partner](/it/docs/partner-portal-customers)
- [Amministrazione dei partner](/it/docs/admin-portal-partners)
- [Abbonamento e licenze](/it/docs/subscription-licensing)
