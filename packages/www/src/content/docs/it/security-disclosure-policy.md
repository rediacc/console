---
title: "Policy di divulgazione delle vulnerabilità"
description: "Come segnalare una vulnerabilità di sicurezza in Rediacc: ambito, safe harbour, come segnalare e quali tempi di risposta aspettarsi."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: it
sourceHash: "a05083f327bd078d"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Rediacc accoglie le segnalazioni di vulnerabilità di sicurezza nei propri prodotti e servizi. Questa policy indica cosa rientra nell'ambito, come segnalare e cosa può aspettarsi chi segnala. Il file di contatto leggibile dalle macchine è in `/.well-known/security.txt` (RFC 9116).

## Ambito

Rientrano nell'ambito:

- La CLI `rdc` e l'orchestratore di macchine `renet`.
- Il server account, il suo portale web e la sua API.
- Ogni sito web di Rediacc sotto `rediacc.com` e `rediacc.cloud`.
- Gli artefatti di rilascio: binari, immagini container e installer.

Non rientrano nell'ambito:

- Problemi che richiedono accesso fisico a una macchina, o un endpoint già controllato da chi segnala.
- Denial of service per volume, spam e social engineering del personale.
- Report di scanner automatici senza impatto dimostrato.
- Vulnerabilità nel software di terze parti che Rediacc ridistribuisce invariato. Vanno al progetto upstream, e una copia qui è gradita.

## Come segnalare

Invia la segnalazione a [security@rediacc.com](mailto:security@rediacc.com), in inglese se possibile, con:

1. Il prodotto e la versione interessati, oppure l'URL.
2. Passaggi per riprodurre il problema, oppure una proof of concept.
3. L'impatto atteso.
4. Se il problema è già pubblico o sfruttato.
5. Un indirizzo di contatto, e se si desidera il riconoscimento.

Dati reali dei clienti restano fuori dalla segnalazione: basta una prova minima di accesso.

## Safe harbour

Rediacc non intraprenderà né sosterrà azioni legali contro chi segnala in buona fede, cioè chi:

- Testa solo account, macchine e dati propri, oppure risorse di proprietà di Rediacc.
- Si ferma alla dimostrazione del problema, senza leggere, modificare, copiare o eliminare dati altrui.
- Non degrada il servizio per gli altri utenti.
- Segnala tempestivamente e mantiene privati i dettagli fino alla data di divulgazione.

Il lavoro entro questi limiti è considerato autorizzato, e Rediacc lo dichiarerà a una terza parte che lo chieda.

## Tempi di risposta

| Passaggio | Obiettivo |
|---|---|
| Conferma di ricezione | 2 giorni lavorativi |
| Prima valutazione, con gravità | 5 giorni lavorativi |
| Aggiornamenti di stato finché è aperta | Almeno ogni 14 giorni |
| Correzione o mitigazione, problema critico | 14 giorni dalla valutazione |
| Correzione o mitigazione, altri problemi confermati | 90 giorni dalla valutazione |

Una segnalazione che richiede più tempo riceve una spiegazione e una nuova data.

## Divulgazione coordinata

Ogni dettaglio viene pubblicato con la correzione, normalmente entro 90 giorni dalla prima valutazione. Chi segnala e desidera una pubblicazione anticipata o posticipata indica una data, e le due parti ne concordano una. Una vulnerabilità già sfruttata in the wild viene gestita come un incidente ([Risposta agli incidenti di sicurezza](/it/docs/security-incident-response)).

## Riconoscimento

Una segnalazione confermata viene riconosciuta nelle note di rilascio o nell'avviso con il nome o l'handle scelto da chi segnala. Rediacc non gestisce un programma di bounty a pagamento.

## Correlati

- [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response)
- [Sicurezza dell'account e API](/it/docs/account-security)
