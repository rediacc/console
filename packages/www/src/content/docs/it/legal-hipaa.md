---
title: "Conformità HIPAA"
description: "Come l'architettura di cifratura e isolamento di Rediacc corrisponde ai requisiti di salvaguardia HIPAA per la protezione delle informazioni sanitarie."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: it
sourceHash: "25d5c42c279aecac"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

L'Health Insurance Portability and Accountability Act (HIPAA) stabilisce gli standard statunitensi per la salvaguardia delle informazioni sanitarie protette (PHI) detenute da entità coperte e dai loro business associate. Testo integrale: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc fornisce salvaguardie tecniche. La conformità HIPAA richiede anche policy, analisi del rischio, formazione e accordi che nessun software può fornire.

## Salvaguardie tecniche

| Requisito | Riferimento | Funzionalità di Rediacc |
|-------------|-----------|--------------------|
| Controllo degli accessi | 45 CFR 164.312(a) | Autenticazione con chiavi SSH, token API con ambito e vincolo all'IP, isolamento tra i repository. |
| Controlli di audit | 45 CFR 164.312(b) | Il registro di audit copre autenticazione, token API, archivio di configurazione, licenze e operazioni sulle macchine, con revisione per utente e per team ed esportazione JSON. |
| Integrità | 45 CFR 164.312(c) | Un fork conserva una copia dei dati originali prima di una modifica. `rdc repo admin validate` controlla il repository cifrato, il suo filesystem e la sua configurazione. |
| Cifratura | 45 CFR 164.312(a)(2)(iv) | Ogni repository è cifrato a riposo con una propria chiave. L'archivio di configurazione è cifrato sul client. |
| Sicurezza della trasmissione | 45 CFR 164.312(e) | Le operazioni remote girano su SSH, e i backup trasferiscono volumi cifrati. |

## Salvaguardie amministrative e fisiche

| Requisito | Funzionalità di Rediacc |
|-------------|--------------------|
| Accesso del personale | Token API con ambito e accesso per team, con token revocati alla rimozione dal team. |
| Incidenti di sicurezza | Il registro di audit registra chi ha fatto cosa per le operazioni che copre. I record di flusso per i piani a pagamento, che mostrano volume e destinazione e non il contenuto, sono previsti e non sono ancora disponibili sugli account ospitati da Rediacc. Non viene generato alcun report specifico per HIPAA. |
| Pianificazione di emergenza | Backup cifrato su più destinazioni con `rdc repo push` e `rdc repo pull`, e fork per il ripristino. |
| Sicurezza di strutture e dispositivi | Il cliente controlla le macchine. Un repository smontato è un volume cifrato illeggibile senza le credenziali. |

## Business Associate Agreement

Il software Rediacc gira sull'infrastruttura del cliente, e i dati dei repository non passano dai sistemi di Rediacc, tranne i backup ospitati, cifrati con chiavi detenute dal cliente, e ciò che leggono [il servizio di comandi ospitato](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e la chat IA quando il cliente li usa. Rediacc stessa non offre alcun BAA. Rediacc AI non deve essere usata con dati sanitari. Un BAA serve in genere con il fornitore di infrastruttura, come un host cloud o di colocation.

L'archivio di configurazione facoltativo sincronizza configurazioni cifrate sul client attraverso il server account di Rediacc, che non è in grado di decifrarle. Se il servizio account di Rediacc richieda un BAA dipende da ciò che l'organizzazione vi memorizza. Tieni le PHI fuori da voci di configurazione, nomi e tag dei repository, e conferma la posizione con un consulente legale.

## Copie di sviluppo

Un fork di un repository con PHI contiene PHI. Gli hook `up()` del Rediaccfile possono eseguire dopo un fork gli script propri dell'organizzazione per rimuovere PHI e token. Rediacc non rende anonimi i dati da sé, quindi verifica il risultato prima che gli sviluppatori usino la copia.

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Archivio di configurazione](/it/docs/config-storage)
- [Modello di sicurezza](/it/docs/security-model)
