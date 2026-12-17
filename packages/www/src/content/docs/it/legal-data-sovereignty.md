---
title: "Sovranità dei dati"
description: "Come l'architettura self-hosted di Rediacc supporta i requisiti di residenza e sovranità dei dati nelle giurisdizioni di tutto il mondo."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: it
sourceHash: "368ad40858af1a1b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Molti Paesi richiedono che i dati personali siano archiviati ed elaborati entro i confini nazionali, oppure limitano i trasferimenti all'estero. Ogni dato dei repository in Rediacc resta sulle macchine scelte dal cliente, quindi collocare quelle macchine nella giurisdizione richiesta mantiene lì i dati. Un fork viene creato sulla stessa macchina, e un backup va solo verso le destinazioni configurate dal cliente.

Questa pagina elenca le leggi coinvolte. Se una determinata distribuzione soddisfi una legge dipende da dove si trovano le macchine e le destinazioni di backup, cosa che decide il cliente.

## Cosa cambia con il self-hosting

| Proprietà | SaaS ospitato | Rediacc self-hosted |
|----------|-------------|---------------------|
| Posizione dei dati dei repository | Data center del fornitore | Le macchine del cliente |
| Trasferimento transfrontaliero dei dati dei repository | Dipende dal fornitore | Nessuno, a meno che il cliente non scelga una destinazione di backup estera |
| Credenziali di cifratura | Spesso gestite dal fornitore | Conservate nella configurazione locale dell'operatore |
| Copie di staging | Possono uscire dal controllo del cliente | Fork sulla stessa macchina |

## Cosa non è locale

Il servizio account di Rediacc (portale, licenze, registro di audit, archivio di configurazione facoltativo) è ospitato da Rediacc nella regione scelta alla registrazione. Contiene dati dell'account e blob di configurazione cifrati, non dati dei repository. Vedi [Regioni dei dati](/it/docs/data-regions) per sapere dove risiede ogni tipo di dato e quali collocazioni sono garantite o al meglio.

## Giurisdizioni

Ogni voce indica la legge e il tipo di regola a cui risponde il self-hosting. Controlla il testo vigente prima di farvi affidamento.

| Giurisdizione | Legge | Regola rilevante |
|--------------|-----|---------------|
| Unione Europea | [GDPR](https://gdpr-info.eu/) | Un trasferimento fuori da UE/SEE richiede uno strumento di trasferimento. Vedi [Conformità GDPR](/it/docs/legal-gdpr). |
| Cina | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Un trasferimento transfrontaliero può richiedere una valutazione di sicurezza. |
| Brasile | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Misure di sicurezza e trasferimenti internazionali limitati. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Un trasferimento può essere limitato ai Paesi elencati. |
| Turchia | [KVKK](https://kvkk.gov.tr/en/) | Il trasferimento internazionale è limitato. |
| Corea del Sud | [PIPA](https://www.pipc.go.kr/eng/index.do) | Cifratura dei dati personali in archiviazione e trasmissione. |
| Giappone | [APPI](https://www.ppc.go.jp/en/legal/) | Un trasferimento richiede una protezione adeguata presso il destinatario. |
| Australia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 sulla comunicazione all'estero e APP 11 sulla sicurezza. |
| Emirati Arabi Uniti | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Misure di sicurezza e trasferimenti limitati. |
| Arabia Saudita | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Restrizioni ai trasferimenti e aspettative di localizzazione. |
| Singapore | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Sicurezza ragionevole e limiti ai trasferimenti. |
| Russia | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Dati personali dei cittadini russi da archiviare su server in Russia. |

Per le leggi che richiedono cifratura o misure di sicurezza, la cifratura a riposo per repository e l'isolamento per repository sono le misure tecniche offerte da Rediacc.

## Mantenere i dati nella giurisdizione

1. Esegui le macchine nel Paese o nella regione richiesti.
2. Punta le destinazioni di backup a storage nella stessa giurisdizione. Vedi [Destinazioni di backup](/it/docs/backup-destinations).
3. Scegli la regione dell'account che corrisponde al requisito legale. La scelta è definitiva.

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Regioni dei dati](/it/docs/data-regions)
- [Conformità GDPR](/it/docs/legal-gdpr)
