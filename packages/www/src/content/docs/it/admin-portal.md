---
title: Portale di amministrazione
description: A cosa servono le pagine del portale di amministrazione Rediacc riservate al root, dalla dashboard e dagli abbonamenti ai clienti, ai crediti IA e alle fatture.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: it
sourceHash: "7260bc5e08ebd1b7"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portale di amministrazione

Il portale di amministrazione è la parte del portale web riservata al root, sotto **/account/admin**. È pensato per chi gestisce un server account: Rediacc per il servizio ospitato, oppure il root di un'installazione on-premise, che serve le stesse pagine. Clienti e partner non lo vedono mai. Questa pagina tratta l'amministrazione di installazione, abbonamenti e clienti. L'amministrazione dei partner e le pagine di contatti, feedback e newsletter hanno pagine dedicate.

## Installazione e abbonamenti

| Pagina | Percorso | Uso |
|---|---|---|
| Dashboard | `/account/admin` | Clienti, abbonamenti e macchine, abbonamenti per piano e stato, e le ultime attivazioni di macchine. Il primo posto dove controllare lo stato del servizio |
| Activity | `/account/admin/activity` | Registro eventi dell'intera installazione. Filtra per categoria, tipo, ID cliente e ID abbonamento, e apri **View details** per un evento |
| Subscriptions | `/account/admin/subscriptions` | Ogni abbonamento con cliente, piano, stato, numero di macchine e scadenza. Ricerca, filtri, **View**, **Create New** ed eliminazione |
| New subscription | `/account/admin/subscriptions/new` | Emette a mano un abbonamento: email o ID del cliente, tipo (subscription o perpetual), attivazioni massime e scadenza facoltativa |
| Subscription detail | `/account/admin/subscriptions/:id` | Piano, funzionalità, limiti di risorse, contatori mensili di emissione e macchine attivate con l'ultimo check-in. **Edit** modifica i limiti, **Delete** rimuove l'abbonamento |

## Clienti e supporto

La pagina cliente su **/account/admin/customers/:id** mostra i dati di registrazione, il ruolo e gli abbonamenti. **Unlock Account** rimuove il blocco dell'accesso. L'impostazione di audit della console rende visibile la cronologia di audit di un cliente a partire da una data scelta, indipendentemente dal piano.

La pagina **/account/admin/name-changes** esamina le richieste di nome visualizzato dei membri. **Approve** applica subito il nome. **Reject** richiede una nota che il membro vede.

## Crediti IA

La pagina **/account/admin/ai-credits** controlla il servizio Rediacc AI.

1. Usa l'interruttore globale per sospendere o riprendere l'IA per tutte le organizzazioni.
2. Per ogni organizzazione, leggi il saldo e usa **Block AI** o **Unblock AI**.
3. Seleziona **Grant credits** per aggiungere un lotto con un importo, un riferimento di pagamento e una scadenza in mesi. Un lotto può essere rimborsato.

## Fatture

La pagina **/account/admin/invoices** archivia le fatture di tutti i clienti, con il numero di fatture, quelle pagate e i ricavi. Cerca per numero di fattura, filtra per stato (paid, open, void o uncollectible) e usa **Regenerate PDF** per rigenerare un documento. Nella riga di una fattura aperta si registra un pagamento arrivato in banca, per intero o in parte, con il giorno e il riferimento bancario. Nella riga di una fattura si registra anche un rimborso, dopo aver inviato il denaro in banca, con l'importo, il giorno e il motivo. Se un partner ha presentato il cliente, la commissione si adegua da sola. Il motivo decide se un agente commerciale mantiene la commissione.

La pagina **/account/admin/contract-notices** elenca le disdette e i recessi. Ognuno vale da quando è arrivato. Lo associ a un account e lo esegua, oppure risponda al cliente per iscritto. Dopo un recesso la pagina mostra quanto denaro va restituito ed entro quale giorno: lo invii dalla banca, poi registri il rimborso sulla fattura con il motivo «Recesso». Una dichiarazione arrivata per lettera o e-mail si inserisce nella stessa pagina.

La scheda **Prova dell’accettazione** nella stessa pagina trova ciò che è stato accettato con un indirizzo e-mail: le versioni dei Termini di servizio, le e-mail su nuove condizioni e i consensi alle modalità non presidiate, ciascuno con la sua data. Funziona anche dopo l’eliminazione dell’account, perché un account eliminato si ritrova solo tramite il suo indirizzo. Ogni ricerca richiede una nuova verifica dell’identità, e il registro delle attività annota chi ha cercato, senza l’indirizzo.

Ogni rimborso crea una nota di credito, che il cliente riceve per e-mail. Un pagamento stornato non ne crea, perché il prezzo è ancora dovuto. La scheda **Vendite a imprese dell’UE** elenca le vendite per cui l’IVA è dovuta dal cliente, per partita IVA, con la scadenza dell’elenco e un file CSV. Sotto ci sono le note di credito e le fatture annullate del periodo.

La scheda **Crediti di servizio** registra un ripristino con i suoi orari, la causa e un’eventuale eccezione, e calcola il credito. Una persona lo conferma. Un credito compensa prima le fatture scadute, poi riduce le prossime fatture al massimo della metà ciascuna e non viene mai pagato in denaro. Il tempo concordato di ogni livello resta disattivato finché non vi è inserita la nostra prova cronometrata di quel livello.

L'elenco **Scadute** mostra quanto resta da pagare, i giorni di ritardo e l'ultimo promemoria, con **Registra un pagamento** accanto a ogni fattura.

Con un pagamento può annotare chi ha pagato. Se non è stato il cliente, scelga un breve motivo e il pagamento conta subito. Il denaro torna solo sul conto da cui è arrivato: il modulo di rimborso lo mostra e chiede conferma, e un altro conto richiede un motivo. Per un privato sono obbligatori il nome e almeno le ultime quattro cifre del conto, oppure un breve motivo se la banca non li mostra. Se una fattura è stata pagata da più conti, a un conto non torna più di quanto ne è arrivato.

## Paesi

La pagina **Paesi** in **/account/admin/countries** elenca ogni paese e zona con il piano gratuito, i piani a pagamento per aziende e per privati, e se i partner possono aderire. Cerchi per nome, o mostri solo i luoghi chiusi, quelli non ancora aperti o gli ordini in attesa. **Dettagli** mostra tutto su un luogo e contiene le sue azioni.

**Escludere un paese** chiude tutto, i piani a pagamento o i piani a pagamento per privati. Scelga fino a tre motivi che i visitatori leggono e aggiunga una nota che vedono solo gli utenti root. Prima di salvare, il modulo mostra le parole pubbliche e quanti ordini in attesa, offerte aperte e contratti in corso sono interessati. Vale subito per nuovi ordini, offerte e account. I contratti in corso non vengono toccati. **Riaprire** ripristina lo stato precedente.

**Cronologia** mostra chi ha modificato una riga, quando e come. Ogni modifica si può annullare. Un luogo chiuso per legge si apre solo con un motivo scritto. Ogni modifica richiede una nuova verifica dell'identità. Ogni ordine conserva lo stato del suo paese nel giorno dell'ordine.

## Token API root

La pagina **/account/admin/root-tokens** genera token con ambito root per un agente che agisce come root da un unico IP associato, dietro una sessione TOTP.

1. Inserisci un nome e una scadenza in giorni, poi crea il token.
2. Copia il segreto. Viene mostrato una sola volta.
3. Revoca un token inutilizzato prima di generarne un altro se il limite di token attivi è stato raggiunto.

La tabella mostra l'IP associato, l'ultimo utilizzo e la scadenza, e **Revoke** termina un token.

## Correlati

- [Amministrazione dei partner](/it/docs/admin-portal-partners)
- [Amministrazione di contatti, feedback e newsletter](/it/docs/admin-portal-inbox)
- [Catena di licenze e delega](/it/docs/license-chain)
- [Installazione on-premise](/it/docs/on-premise)
- [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response)
- [Archivio di configurazione](/it/docs/config-storage)
