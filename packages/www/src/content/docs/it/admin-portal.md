---
title: Portale di amministrazione
description: A cosa servono le pagine del portale di amministrazione Rediacc riservate al root, dalla dashboard e dagli abbonamenti ai clienti, ai crediti AI e alle fatture.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: it
sourceHash: "baa85db010a4abe1"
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
| New subscription | `/account/admin/subscriptions/new` | Emette a mano un abbonamento per un accordo concluso fuori dal checkout: email o ID del cliente, tipo (subscription, trial o perpetual), attivazioni massime e scadenza facoltativa |
| Subscription detail | `/account/admin/subscriptions/:id` | Piano, funzionalità, limiti di risorse, contatori mensili di emissione e macchine attivate con l'ultimo check-in. **Edit** modifica i limiti, **Delete** rimuove l'abbonamento |

## Clienti e supporto

La pagina cliente su **/account/admin/customers/:id** mostra i dati di registrazione, il ruolo e gli abbonamenti. **Unlock Account** rimuove il blocco dell'accesso. L'impostazione di audit della console rende visibile la cronologia di audit di un cliente a partire da una data scelta, indipendentemente dal piano.

La pagina **/account/admin/name-changes** esamina le richieste di nome visualizzato dei membri. **Approve** applica subito il nome. **Reject** richiede una nota che il membro vede.

## Crediti AI

La pagina **/account/admin/ai-credits** controlla il servizio AI di Rediacc.

1. Usa l'interruttore globale per sospendere o riprendere l'AI per tutte le organizzazioni.
2. Per ogni organizzazione, leggi il saldo e usa **Block AI** o **Unblock AI**.
3. Seleziona **Grant credits** per aggiungere un lotto con un importo, un riferimento di pagamento e una scadenza in mesi. Un lotto può essere rimborsato.

## Fatture

La pagina **/account/admin/invoices** archivia le fatture di tutti i clienti, con il numero di fatture, quelle pagate e i ricavi. Cerca per numero di fattura, filtra per stato (paid, open, void o uncollectible) e usa **Regenerate PDF** per rigenerare un documento.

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
