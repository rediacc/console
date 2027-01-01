---
title: "Abbonamento e licenze"
description: "Come si combinano piani, macchine e licenze dei repository, e come controllare e aggiornare le licenze dalla CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: it
sourceHash: "bbce4734116655b2"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Abbonamento e licenze

Le licenze decidono quante macchine copre un abbonamento e se un repository può essere creato, ridimensionato o sottoposto a backup. Collaborano tre parti. Il server account firma le licenze e tiene traccia dell'utilizzo. `rdc` sulla workstation richiede le licenze e le installa sulle macchine via SSH. L'agente Rediacc su ogni macchina convalida in locale la licenza installata, senza chiamare il server account.

## Due tipi di limite

- **Le licenze** coprono macchine: ogni licenza copre fino a 5 macchine nello stesso momento. Una macchina che aggiungi è gratuita per i primi 7 giorni. Vedi [Macchine e cluster](/it/docs/subscription-licensing-slots).
- **Le licenze dei repository** sono file firmati che autorizzano un repository su una macchina. Portano i limiti del piano e una scadenza. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations).

I limiti dei piani derivano da un'unica tabella nel pacchetto condiviso, e un test verifica che le celle delle licenze e dei team nella [pagina dei prezzi](/it/pricing) coincidano con quella stessa tabella. Enterprise è venduto da un partner certificato nel paese del cliente, oppure direttamente da Rediacc.

| Piano | Licenze | Macchine | Dimensione del repository (GB) | Configurazioni al mese | Utenti | Repository | CPU per macchina |
|---|---|---|---|---|---|---|---|
| Licenza gratuita | 1 | Qualsiasi numero | 3 | 0 | 1 | 1 | 16 |
| Gratuito | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | Da 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 per licenza | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per licenza | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | Da 1 a {{limit:BUSINESS.floatingMax}} | 5 per licenza | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per licenza | Nessun limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o più | 5 per licenza | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per licenza | Nessun limite | Nessun limite | Nessun limite |

La dimensione del repository e le configurazioni al mese di Enterprise sono valori predefiniti che un preventivo Enterprise può aumentare.

## Come viene concessa la licenza a un comando di repository

1. Accedi con `rdc auth login`.
2. Esegui un comando di repository come `rdc repo create` o `rdc repo up`.
3. Se la licenza richiesta manca o è scaduta, `rdc` ne richiede una nuova al server account.
4. `rdc` scrive la licenza firmata sulla macchina, che la convalida in locale prima che l'operazione prosegua.

Una prima operazione con licenza che non trova alcuna licenza avvia un passaggio di autorizzazione in un terminale interattivo: la CLI stampa un URL, prova ad aprire il browser e riprova una volta dopo l'approvazione. Gli ambienti non interattivi non attendono mai un browser. Richiedono invece un token con ambito:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Funziona anche impostare `REDIACC_TOKEN` e `REDIACC_ACCOUNT_SERVER` nell'ambiente. Limita l'ambito del token alle operazioni che servono all'automazione. Vedi [La CLI e l'agente server](/it/docs/cli-and-server-agent) per la divisione tra workstation e server.

<a id="license-check"></a>

## Cosa invia il controllo della licenza

`rdc` chiede una licenza al server degli account quando un'app viene creata, copiata, spostata o ripristinata. La macchina la rinnova da sola, circa ogni 30 giorni, o circa ogni 4 giorni per una copia. La licenza senza account si rinnova ogni 48 ore. Le app in esecuzione non hanno mai bisogno di questo contatto.

| Inviato | Scopo | Conservato |
|---|---|---|
| Un codice della macchina: un hash dell'ID hardware, dell'ID di sistema e degli indirizzi delle schede di rete | Legare la licenza alla macchina e contare le macchine | 13 mesi dopo l'ultimo utilizzo |
| Il numero di CPU | Verificare la dimensione della macchina prevista dal piano | 400 giorni |
| Gli ID dell'app e del suo originale, se è un originale o una copia, e la dimensione richiesta | Emettere la licenza giusta | Nello storico delle licenze 13 mesi dopo l'ultima licenza dell'app, oppure finché esiste lo storico se per l'app non è registrata alcuna organizzazione. Il resto 400 giorni |
| L'ID dell'app, conservato con l'organizzazione a cui appartiene | Ripristinare in qualsiasi momento i dati propri del cliente e proteggere dagli abusi | Finché esiste l'account, poi un checksum dell'ID senza l'account per 24 mesi. Con una Free License l'ID non ha data di fine: una sola licenza di questo tipo per app |
| L'ID dello storage | Legarvi la licenza | 400 giorni |
| Per le app che non sono un unico disco cifrato, come Kubernetes: tipo, dimensione, ora di modifica e diritti di accesso dello storage. Altrimenti l'ID del disco cifrato | Accorgersi di una licenza usata altrove | Non conservato |
| L'account che ha effettuato l'accesso | Sapere chi l'ha chiesta | 400 giorni |
| Se il lavoro è nuovo o un ripristino, e di quale app | Un ripristino non attende mai | Non conservato |
| Se `rdc` è in esecuzione per un agente IA | La macchina è registrata come dell'agente | Finché esiste la macchina |
| A un rinnovo, la licenza attuale o le sue date | Dimostrare il rinnovo e saltare ciò che non è ancora in scadenza | Non conservato |
| La versione di `rdc` | Rifiutare le versioni troppo vecchie | Non conservato. Con una Free License, 3 anni insieme all'accettazione |
| Solo per una Free License, l'accettazione dei Termini e la dichiarazione sui paesi chiusi | Prova | L'accettazione 3 anni, la dichiarazione 5 anni dalla fine dell'anno in cui è stata resa |

L'indirizzo IP non viene salvato con una licenza. Per una Free License, un suo hash calcolato con una chiave viene conservato per 72 ore. Il paese dell'indirizzo decide se lì è possibile una nuova licenza. Conserviamo questo paese per lo stesso tempo della dichiarazione. Vedi [Paesi chiusi](/it/docs/installation#closed-countries).

Una richiesta di licenza non contiene i nomi di macchine e app né il contenuto dei file. Separatamente, `rdc` scrive il [registro delle attività](/it/docs/account-security-activity) della tua organizzazione: i nomi della macchina e dell'app, il comando, il suo risultato e un testo di errore, conservati per tre mesi. Con [un tuo server degli account](/it/docs/on-premise), le macchine parlano solo con quel server.

## Come iniziano, si rinnovano e finiscono i piani a pagamento

I piani a pagamento partono subito e vengono fatturati. Il pagamento è dovuto entro 14 giorni, e un account la cui fattura resta non pagata circa 7 giorni dopo torna al piano già pagato oppure, in mancanza, a un piano gratuito. La prima licenza di un'impresa che ordina un anno nel portale account e non ci ha mai pagato una fattura inizia con una data di fine anticipata, indicata nella pagina dell'ordine. Il pagamento le dà la durata completa dal primo giorno. Non esiste una prova dei piani a pagamento. Un partner Rediacc certificato può rilasciare una licenza di test a un cliente che valuta seriamente Enterprise: massimo 30 giorni su un massimo di 10 macchine, una sola volta per cliente.

Un piano mensile si rinnova con una fattura. La fattura del mese successivo arriva 14 giorni prima della fine del mese pagato e scade nel suo ultimo giorno. Proprietari e amministratori ricevono promemoria via e-mail. Dalla scadenza in poi anche il portale mostra loro quanto resta da pagare, le coordinate bancarie e il giorno in cui il piano cambierebbe.

Anche il piano annuale di un'azienda si rinnova con una fattura. Un'e-mail inviata 60 giorni prima indica il prezzo dell'anno successivo. La fattura arriva 30 giorni prima della fine dell'anno pagato e scade nel suo ultimo giorno. Il piano annuale di un privato termina dopo il suo anno: circa un mese prima arriva un'e-mail, e da quel momento lo stesso piano può essere ordinato di nuovo senza perdere giorni pagati.

Quando cambiano i Termini di servizio, un piano pagato prosegue secondo la versione accettata fino alla fine del periodo pagato. Il periodo successivo viene fatturato dopo che un proprietario o un amministratore ha accettato la nuova versione.

Il piano Gratuito (un account registrato senza costi) è il punto di partenza di ogni nuovo account ed è il livello minimo permanente. Un account vi torna quando termina un abbonamento a pagamento, per disdetta o per una fattura non pagata. Un repository in esecuzione continua a funzionare dopo la fine di un abbonamento. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations) per cosa si ferma e quando.

I canali Edge e Stable hanno lo stesso account, gli stessi piani e gli stessi limiti. Vedi [Canali di rilascio](/it/docs/release-channels).

## Ordini, prezzi e IVA

La pagina dell'ordine chiede chi ordina: un'azienda, un ente pubblico o un'altra organizzazione, oppure un privato. Sopra il pulsante d'ordine mostra il piano, il numero di licenze, il periodo di fatturazione, il prezzo, l'IVA e quando il piano si rinnova o termina. Il paese di fatturazione decide la valuta: euro nell'Unione europea, in Islanda, Liechtenstein, Norvegia, Svizzera, Regno Unito, Andorra, Monaco, San Marino e Vaticano, dollari statunitensi nel resto del mondo. Dove un paese ha più di una valuta, la pagina dell'ordine e il menu **Località e lingua** permettono di sceglierla. Il prezzo viene allora dal listino di quella valuta e l'IVA dal paese di fatturazione. Un periodo pagato mantiene la sua valuta. Le fatture si pagano con bonifico bancario.

| Chi ordina | Prezzo mostrato | IVA in fattura |
|---|---|---|
| Azienda in un altro paese UE, partita IVA confermata | IVA esclusa | Nessuna, la dichiara l'azienda stessa (inversione contabile) |
| Azienda fuori dall'UE | IVA esclusa | Nessuna, salvo che la legge del paese o Stato richieda lì un'imposta; mostrata prima dell'ordine |
| Ogni altra azienda | IVA esclusa | Aggiunta e mostrata prima dell'ordine |
| Privato nell'UE | Prezzo totale con IVA | Inclusa e indicata in fattura |
| Privato fuori dall'UE | Prezzo totale | L'imposta di quel paese, se dovuta, indicata in fattura |

I clienti privati possono ordinare Professional e Business, al mese o all'anno. La pagina [Dove è disponibile Rediacc](/it/availability) mostra per ogni paese che cosa possono ordinare aziende e privati e perché qualcosa non è ancora possibile. Enterprise, i preventivi, i crediti IA, le Politiche di Manutenzione e i servizi a pagamento sono solo per aziende e altre organizzazioni. La [pagina dei prezzi](/it/pricing) mostra il prezzo totale per ogni paese UE sotto **Privato (IVA inclusa)**. I prezzi per le aziende su quella pagina sono IVA esclusa.

Più licenze, o il passaggio da Professional a Business, hanno effetto subito. Viene fatturata solo la differenza per i giorni rimanenti del periodo pagato, e la fine del periodo non cambia. Se quella fattura resta non pagata, viene annullata solo la modifica e il piano pagato prosegue. Il passaggio dalla fatturazione mensile a quella annuale apre un nuovo periodo, e i giorni non utilizzati del mese pagato vengono detratti dalla nuova fattura. Ridurre le licenze è possibile dal periodo successivo, tramite il supporto.

## Disdire e recedere

Un piano a pagamento può essere disdetto in qualsiasi momento. Resta attivo fino alla fine del periodo già pagato e non viene emessa nessuna altra fattura. Ci sono tre modi:

1. Il proprietario disdice nella pagina dell'abbonamento del portale (**/account/subscription**). Fino all'ultimo giorno la disdetta può essere annullata lì.
2. La pagina [Disdire i contratti qui](/it/cancel-contract) funziona senza accedere. Ogni pagina del sito web la collega in fondo.
3. Un'e-mail a [contact@rediacc.com](mailto:contact@rediacc.com).

Il portale e la pagina confermano subito la ricezione via e-mail, con data e ora. Dopo una dichiarazione sulla pagina, anche il proprietario dell'account riceve un'e-mail con un pulsante che la esegue. Senza il pulsante lo fa una persona, e la dichiarazione vale dal momento in cui è arrivata.

Un privato può anche recedere da un ordine entro 14 giorni, senza motivo, nel portale o nella pagina [Recedere dal contratto](/it/withdraw-contract). Il denaro pagato torna con bonifico bancario entro 14 giorni. I giorni di utilizzo vengono addebitati solo se al momento dell'ordine il cliente ha chiesto di iniziare prima della fine di questi 14 giorni. L'account ha poi il piano che aveva prima dell'ordine. Dopo un recesso, il piano successivo della stessa persona inizia quando il pagamento è arrivato.

## Controllare e aggiornare le licenze

Mostra lo stato dell'abbonamento, oppure lo stato di una macchina:

```bash
rdc plan status
rdc plan status -m <machine>
```

Aggiorna la licenza di un repository su una macchina:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Il ref di `--repo` deve risolversi nella configurazione locale di `rdc`. Un repository presente sulla macchina ma assente dalla configurazione viene riportato come errore. Per i dettagli della licenza installata, compreso lo stato del rinnovo, esegui `rdc machine status <machine> --licenses`.

## Licenze di test

La scheda Test licenses delle impostazioni dell'account (**/account/eval-licenses**) elenca le licenze di test emesse all'organizzazione, di solito da un partner Rediacc che esegue una proof of concept. Ogni riga mostra l'edizione, la data di emissione, la scadenza con i giorni rimanenti e lo stato. **Scarica** salva il file di licenza di una licenza di test attiva ed è disabilitato dopo la scadenza. La scadenza è un arresto definitivo. Gli avvisi email seguono la preferenza sulla scadenza delle licenze di test in [Avvisi del portale e notifiche email](/it/docs/portal-notifications).

## Invita e guadagna

Quando il programma è aperto, i clienti aziendali trovano **/account/refer** nel portale. Contiene un link personale e un breve testo da condividere. La pagina indica il premio, cioè uno sconto su una fattura o più repository, e anche la persona invitata può riceverne uno. Le regole dicono quando arriva e se c'è un limite. Non c'è premio per i propri account o la propria azienda, né per chi è stato presentato da un partner Rediacc. Una persona può controllare prima un nuovo invitato.

Lo sconto su una fattura funziona in due modi. Per la persona invitata è uno sconto che riduce il prezzo prima dell'IVA. Per il cliente che ha condiviso il link è un premio: l'IVA si calcola sul prezzo intero e il premio viene sottratto dal totale. La fattura lo mostra sotto il totale. Il premio è un importo in dollari statunitensi. Una fattura in euro mostra lo stesso valore in euro, al cambio del listino in euro. Se la fattura è più bassa, il resto va perso.

Un cliente che ha conosciuto Rediacc tramite un partner può inserire il codice partner nella pagina dell'abbonamento. Il termine lì indicato decorre dalla prima registrazione dell'azienda, non di ogni account. Non è un codice sconto.

## Correlati

- [Macchine e cluster](/it/docs/subscription-licensing-slots)
- [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations)
- [Rinnovo della licenza sulle macchine](/it/docs/subscription-licensing-renewal)
- [Catena di licenze e delega](/it/docs/license-chain)
- [Installazione on-premise](/it/docs/on-premise)
