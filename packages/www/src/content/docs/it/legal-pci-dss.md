---
title: "Conformità PCI DSS"
description: "Come la cifratura, l'isolamento per repository e il registro di audit di Rediacc corrispondono ai requisiti PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: it
sourceHash: "9b62d022863d0938"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

PCI DSS v4.0.1 si applica a qualsiasi organizzazione che memorizza, elabora o trasmette dati dei titolari di carta. Riferimento: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc è uno strumento infrastrutturale e non è un servizio certificato PCI. L'isolamento dei repository e la cifratura possono ridurre i sistemi che contengono dati dei titolari di carta. Definizione dell'ambito, prove e valutazione restano compito dell'organizzazione insieme al proprio assessor.

## Corrispondenza con i requisiti

| Requisito | Funzionalità di Rediacc |
|-------------|--------------------|
| Req 1, controlli di sicurezza di rete | Ogni repository gira nel proprio daemon Docker e nella propria rete, e i container di repository diversi non comunicano. |
| Req 2, configurazioni sicure | Gli hook del ciclo di vita del Rediaccfile rendono la configurazione riproducibile. Le credenziali di cifratura sono casuali. |
| Req 3, protezione dei dati di account memorizzati | Ogni repository è cifrato a riposo con una propria chiave. |
| Req 4, protezione dei dati in transito | Le operazioni remote girano su SSH, e i backup trasferiscono volumi cifrati. |
| Req 6, sviluppo sicuro | Un fork offre un ambiente di test senza connessione alla produzione. Un fork contiene comunque dati di produzione, quindi va sanificato oppure trattato come rientrante nell'ambito. |
| Req 7, limitazione dell'accesso | L'accesso a un repository non concede l'accesso a un altro. Autenticazione con chiavi SSH. |
| Req 8, identificazione e autenticazione | Chiavi SSH, token API con ambito e vincolo all'IP, autenticazione a due fattori facoltativa. |
| Req 9, accesso fisico | Il cliente controlla le macchine. Un volume cifrato è illeggibile senza le credenziali. |
| Req 10, registrazione e monitoraggio | Il registro di audit registra autenticazione, token API, archivio di configurazione, licenze e operazioni sulle macchine, filtrabili per utente, team, tipo e data, con esportazione JSON. |
| Req 12.8, fornitori terzi | Rediacc non tratta i dati dei repository, tranne i backup ospitati, che conserva cifrati, e ciò che leggono [il servizio di comandi ospitato](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e la chat IA quando l'organizzazione li usa. |

## Segmentazione di rete

L'isolamento è predefinito per ogni repository, non un insieme di regole firewall da mantenere. Un repository per l'elaborazione dei pagamenti ha il proprio daemon Docker e la propria rete, separati dalle altre applicazioni sulla stessa macchina.

Stabilire se questa segmentazione soddisfi il Req 1 per un determinato ambiente dei dati dei titolari di carta è decisione dell'assessor. Restano fuori dal confine del repository i controlli a livello di host, il firewall della macchina e l'accesso alla macchina.

## Ambito

Il self-hosting può ridurre l'ambito in questi modi:

- Nessun fornitore cloud si trova nel flusso dei dati dei titolari di carta attraverso Rediacc.
- Le credenziali di cifratura sono conservate nella configurazione del cliente.
- Il cliente gestisce la sicurezza fisica.

Il servizio account di Rediacc gestisce dati dell'account e delle licenze, non il contenuto dei repository. Tieni i dati dei titolari di carta fuori da voci dell'archivio di configurazione, nomi e tag dei repository.

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Architettura](/it/docs/architecture)
- [Sicurezza dell'account](/it/docs/account-security)
