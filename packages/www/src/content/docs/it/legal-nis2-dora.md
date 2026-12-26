---
title: "NIS2 e DORA"
description: "Come Rediacc risponde ai requisiti della direttiva UE NIS2 sulla cibersicurezza e del regolamento DORA sulla resilienza operativa digitale."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: it
sourceHash: "a0e6498565264559"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

NIS2 e DORA stabiliscono requisiti di cibersicurezza e di resilienza operativa per i settori critici e per il settore finanziario dell'UE. Rediacc fornisce controlli tecnici e prove sugli incidenti. La classificazione come soggetto essenziale, le valutazioni del rischio e le notifiche restano all'organizzazione.

## NIS2

La [Direttiva (UE) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) riguarda i soggetti "essenziali" e "importanti".

| Requisito | Funzionalità di Rediacc |
|-------------|--------------------|
| Gestione del rischio (art. 21) | Cifratura a riposo per repository, isolamento per repository, accesso alle macchine solo via SSH, registro di audit. |
| Gestione degli incidenti (art. 21(2)(b)) | Nei piani a pagamento, record dei flussi di rete per repository a un livello scelto per ciascun repository, e una timeline dell'indagine. Un record di flusso mostra volume e destinazione, non il contenuto. |
| Continuità operativa (art. 21(2)(c)) | `rdc repo push` e `rdc repo pull` verso destinazioni di backup cifrate, e fork per il rollback. |
| Catena di fornitura (art. 21(2)(d)) | I dati dei repository restano sulle macchine del cliente, tranne i backup ospitati e ciò che leggono [il servizio di comandi ospitato](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e la chat IA. I backup in hosting sono archiviati cifrati presso Cloudflare, un'azienda statunitense. Il servizio account di Rediacc resta un fornitore, a meno che non lo gestisca il cliente. Con Rediacc AI, Anthropic è un ulteriore fornitore nella catena. |
| Sicurezza di rete (art. 21(2)(e)) | Un daemon Docker e una rete per repository. |
| Cifratura (art. 21(2)(h)) | Ogni repository cifrato a riposo con una propria chiave. Archivio di configurazione cifrato sul client. |
| Controllo degli accessi (art. 21(2)(i)) | Chiavi SSH, token API con ambito e vincolo all'IP, autenticazione a due fattori facoltativa. |
| Notifica degli incidenti (art. 23) | Dichiarare un incidente avvia i timer di 24 ore e 72 ore. Il mese per il report finale decorre dalla notifica. |

### Notifica degli incidenti

Dichiarare un incidente registra il momento della presa di conoscenza e da lì fa partire tre timer: 24 ore per il preallarme, 72 ore per la notifica e un mese di calendario dopo la notifica per il report finale. Ogni fase viene preparata come report firmato in PDF, JSON e STIX 2.1, con una mappa dei campi verso la Direttiva.

Stabilire se un incidente sia significativo, e cosa venga inviato al CSIRT o all'autorità competente, resta una valutazione e una notifica del cliente. Vedi [Risposta agli incidenti](/it/docs/incident-response) e [Report di incidente](/it/docs/incident-reports).

## DORA

Il [Regolamento (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) riguarda banche, assicurazioni, imprese di investimento e fornitori di cripto-attività.

| Requisito | Funzionalità di Rediacc |
|-------------|--------------------|
| Gestione del rischio ICT (art. 6) | Cifratura, isolamento, registro di audit e backup come livello di controllo tecnico. |
| Protezione (art. 9) | Cifratura a riposo per repository, isolamento per repository, accesso solo via SSH. |
| Rilevamento (art. 10) | Un rilevatore di anomalie genera un avviso di sicurezza per il traffico insolito rispetto a una baseline appresa per ciascun repository. Non dimostra una violazione e copre solo i repository con cattura dei flussi attiva in un piano a pagamento. Il registro di audit supporta la revisione per utente e per team. |
| Risposta e ripristino (art. 11) | Fork per il rollback e i test di ripristino, più backup su più destinazioni. |
| Rischio ICT di terze parti (art. 28-30) | Ogni dato dei repository resta sull'infrastruttura dell'istituzione, tranne i backup ospitati e ciò che leggono il servizio di comandi ospitato e la chat IA. I backup in hosting sono archiviati cifrati presso Cloudflare, un'azienda statunitense. L'uso del servizio account di Rediacc potrebbe comunque dover essere registrato come servizio ICT. |
| Test di resilienza (art. 24-27) | Esegui i test su un fork invece che sulla produzione. |

### Eseguire i test su un fork

1. Crea il fork del repository di produzione con `rdc repo fork`.
2. Esegui i test sul fork.
3. Elimina il fork con `rdc repo delete name:tag`.

Il fork è una copia sulla stessa macchina che contiene dati di produzione, quindi controlli di accesso ed eventuale sanificazione si applicano a esso come alla produzione.

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Destinazioni di backup](/it/docs/backup-destinations)
- [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response)
