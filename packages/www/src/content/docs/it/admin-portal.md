---
title: Portale di amministrazione
description: A cosa serve ogni pagina del portale di amministrazione Rediacc, dalla dashboard e dagli abbonamenti ai partner, ai preventivi e alla banca di domande.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: it
sourceHash: "bc5fd4d3fe00da96"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portale di amministrazione

Il portale di amministrazione è la parte del portale web riservata al root, sotto **/account/admin**. È destinato all'operatore di un server account: Rediacc stessa per il servizio ospitato, oppure il root di un'installazione on-premise, che serve le stesse pagine. Clienti e partner non lo vedono mai.

Ogni sezione qui sotto corrisponde a una pagina, con la sua funzione e le azioni principali. I certificati di delega, i certificati on-premise, gli incidenti di sicurezza, l'amministrazione dell'archiviazione della configurazione e la policy di versione hanno una documentazione propria: vedi [Catena di licenze](/it/docs/license-chain), [On-Premise](/it/docs/on-premise), [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response), [Archiviazione della configurazione](/it/docs/config-storage) e [Canali di rilascio](/it/docs/release-channels).

## Dashboard di amministrazione

La dashboard, su **/account/admin**, offre a colpo d'occhio lo stato dell'installazione: totale di clienti, abbonamenti e macchine, design partner, abbonamenti per piano e per stato, e le attivazioni di macchine più recenti. È la prima tappa per verificare che il servizio sia in buona salute.

## Attività

La pagina delle attività, su **/account/admin/activity**, è il registro degli eventi dell'intera installazione. I filtri la restringono per categoria, tipo, ID cliente e ID abbonamento. Ogni riga mostra cliente, abbonamento, attore e origine, e **Visualizza dettagli** apre l'evento completo. Serve a capire chi ha fatto cosa e quando.

## Abbonamenti

La pagina degli abbonamenti, su **/account/admin/subscriptions**, elenca ogni abbonamento con cliente, organizzazione, piano, stato, numero di macchine e scadenza. Si cerca per e-mail o ID e si filtra per piano e stato. **Visualizza** apre un abbonamento, **Crea nuovo** ne avvia uno manuale, e un abbonamento può essere eliminato dall'elenco.

## Crea abbonamento

Il modulo **/account/admin/subscriptions/new** emette un abbonamento a mano, per gli accordi conclusi fuori dal checkout self-service. Richiede l'e-mail o l'ID del cliente, un tipo (abbonamento, prova o perpetuo), il numero massimo di attivazioni e una scadenza facoltativa.

## Dettaglio abbonamento

La pagina **/account/admin/subscriptions/:id** mostra un abbonamento: informazioni sul piano, funzionalità e limiti di risorse, i contatori mensili di emissione delle licenze repo e le macchine attivate con l'ultimo check-in. **Modifica** cambia i limiti e **Elimina** rimuove l'abbonamento.

## Dettaglio cliente

La pagina **/account/admin/customers/:id** mostra i dati di registrazione di un cliente, il ruolo e gli abbonamenti. Copre anche due azioni di supporto. **Sblocca account** annulla un blocco di accesso, e l'impostazione di audit della console rende visibile la cronologia di audit di un cliente a partire da una data scelta, indipendentemente dal piano.

## Crediti IA

La pagina **/account/admin/ai-credits** controlla il servizio Rediacc AI. L'interruttore globale mette in pausa o riprende l'IA per tutte le organizzazioni. Per ogni organizzazione la pagina mostra il saldo, **Blocca IA** e **Sblocca IA** controllano l'accesso, e **Assegna crediti** aggiunge un lotto con un importo, un riferimento di pagamento e una scadenza in mesi. Un lotto può essere rimborsato.

## Fatture

La pagina **/account/admin/invoices** archivia le fatture di tutti i clienti. I totali mostrano il numero di fatture, le fatture pagate e i ricavi. Si cerca per numero di fattura, si filtra per stato (pagata, aperta, annullata o inesigibile), e **Rigenera PDF** ricostruisce il documento di una fattura.

## Panoramica contatti

La pagina **/account/admin/contact** conta gli invii del modulo di contatto: il totale, gli ultimi sette giorni e una suddivisione per argomento. È il riepilogo sopra l'elenco degli invii.

## Invii dei contatti

La pagina **/account/admin/contact/submissions** elenca ogni messaggio del modulo di contatto del sito, con nome, argomento, origine e lingua. I filtri riguardano lo stato (nuovo, letto, risposto, archiviato) e l'argomento, e a un invio si può assegnare uno stato oppure eliminarlo.

## Panoramica feedback

La pagina **/account/admin/feedback** riassume i report inviati dal comando `rdc feedback`: il numero di impronte distinte e il totale delle occorrenze, con un link ai report.

## Report di feedback

La pagina **/account/admin/feedback/reports** elenca i report raggruppati per impronta, con comando, errore, occorrenze, autori, organizzazioni, versioni, prima e ultima comparsa. Lo stato di un gruppo si cambia qui, e un gruppo risolto registra la versione che lo ha corretto.

## Newsletter

La pagina **/account/admin/newsletter** riporta la crescita della newsletter: iscritti per origine, tasso di conversione e download dei lead magnet.

## Iscritti alla newsletter

La pagina **/account/admin/newsletter/subscribers** elenca gli iscritti con origine, lingua e stato (in attesa, confermato o disiscritto). Si filtra per stato o origine e si può eliminare un iscritto.

## Lead magnet

La pagina **/account/admin/newsletter/lead-magnets** elenca i download delle risorse ad accesso vincolato del sito, con il lead magnet e la data.

## Token API root

La pagina **/account/admin/root-tokens** crea token con ambito root che permettono a un agente di agire come root da un IP associato, dietro una sessione TOTP. Un token ha un nome e una scadenza in giorni. Il segreto viene mostrato una sola volta alla creazione, e un limite sui token attivi impone di revocarne uno prima di crearne un altro. La tabella mostra l'IP associato, l'ultimo utilizzo e la scadenza, e **Revoca** termina un token.

## Partner

La pagina **/account/admin/partners** è l'elenco dei partner attivi con azienda, livello e data di adesione, filtrabile per livello e stato. Aprendo una riga si arriva al dettaglio del partner.

## Dettaglio partner

La pagina **/account/admin/partners/:id** gestisce un singolo partner. **Aggiorna livello** assegna un livello, e il livello effettivo scende a Registered quando un partner Silver o superiore non ha due certificati validi. La pagina contiene anche sospensione e riattivazione, l'approvazione della scheda per l'elenco pubblico, le deroghe ai limiti delle licenze di valutazione, la checklist di conformità, i membri, i certificati (con revoca) e le trattative.

## Candidature partner

La pagina **/account/admin/partner-applications** è la coda delle candidature per entrare nel programma. **Esamina** mostra i dati del candidato. **Approva** crea l'organizzazione partner e invia al candidato un link di accesso via e-mail, e **Rifiuta** richiede un motivo che il candidato vede.

## Trattative dei partner

La pagina **/account/admin/partner-deals** è la coda delle trattative registrate. Un dominio registrato da più di un partner viene segnalato come conflitto. **Approva** avvia la finestra di protezione di 90 giorni, **Rifiuta** richiede un motivo, e un preventivo emesso mostra il suo stato di assegnazione con **Assegna manualmente** dove serve.

## Preventivi dei partner

La pagina **/account/admin/partner-quotes** elenca i preventivi emessi per tutti i partner con cliente, valore totale del contratto, margine e validità, filtrabili per partner e in base all'avvenuta assegnazione della licenza.

## Dettaglio preventivo partner

La pagina **/account/admin/partner-quotes/:id** mostra il riepilogo della proposta, l'economia del partner, la trattativa collegata e il cliente. **Registra pagamento e assegna licenza** porta l'abbonamento del cliente all'edizione del preventivo una volta ricevuto il pagamento. L'assegnazione non può essere annullata, e una licenza di valutazione attiva viene sostituita.

## Banca di domande

La pagina **/account/admin/question-bank** gestisce le domande dell'esame di certificazione per percorso, argomento e difficoltà. Le domande si creano e si modificano con le loro opzioni, la risposta corretta e la spiegazione. **Disattiva** toglie una domanda dai nuovi esami senza eliminarla, così i tentativi precedenti restano coerenti.

## Certificati dei partner

La pagina **/account/admin/certificates** elenca le certificazioni possedute da tutti i partner, filtrabili per partner. **Revoca** toglie subito un certificato al suo titolare.

## Versioni del catalogo

La pagina **/account/admin/catalog-versions** elenca i cataloghi del configuratore offerte pubblicati. **Visualizza** mostra il contenuto di una versione, e un nuovo catalogo si pubblica incollandone il JSON, che viene convalidato prima del salvataggio.

## Supervisione delle valutazioni

La pagina **/account/admin/evals** supervisiona le licenze di valutazione emesse dai partner, con partner, cliente, piano e date di rilascio e scadenza. I filtri riguardano lo stato e le licenze in scadenza entro sette giorni. **Revoca** termina una valutazione, sospende l'abbonamento di prova del cliente e libera uno degli slot di valutazione del partner.

## Richieste di cambio nome

La pagina **/account/admin/name-changes** esamina le modifiche del nome visualizzato richieste dai membri. **Approva** aggiorna subito il nome, e **Rifiuta** richiede una nota che ne spieghi il motivo.
