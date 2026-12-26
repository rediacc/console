---
title: "Risposta agli incidenti di sicurezza"
description: "Come Rediacc gestisce i propri incidenti di sicurezza: gli avvisi a fasi ai clienti, i campi dell'art. 33(3) del GDPR, il percorso di segnalazione CRA e cosa ricevono i clienti."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: it
sourceHash: "5872c4e2491707fc"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Questa pagina descrive cosa succede quando Rediacc stessa subisce un incidente di sicurezza, come la compromissione dei propri sistemi o una vulnerabilità attivamente sfruttata nei propri prodotti. Gli incidenti all'interno dei repository del cliente sono da indagare e segnalare a cura del cliente, e Rediacc fornisce gli strumenti per le prove ([Risposta agli incidenti](/it/docs/incident-response)). Le segnalazioni di vulnerabilità dall'esterno seguono la [policy di divulgazione](/it/docs/security-disclosure-policy).

## Fasi

Ogni incidente ha un timer che parte quando Rediacc ne viene a conoscenza. Le informazioni vengono rilasciate a fasi, perché il quadro completo raramente è noto il primo giorno e l'art. 33(4) del GDPR consente informazioni a fasi.

| Fase | Scadenza | Contenuto |
|---|---|---|
| Preallarme | Entro 24 ore | Cosa si sa finora, e se si sospettano atti dolosi |
| Notifica | Entro 72 ore | La natura dell'incidente, una valutazione iniziale e le misure adottate |
| Report finale | Entro un mese dalla notifica; 14 giorni dopo che è disponibile una misura correttiva o di mitigazione per una vulnerabilità attivamente sfruttata | Una descrizione dettagliata, la causa radice e le misure applicate e in corso |

## Campi dell'art. 33(3)

Ogni fase porta le quattro voci dell'art. 33(3) del GDPR:

1. La natura della violazione, con le categorie e il numero approssimativo di interessati e di record.
2. Il nome e i dati di contatto del punto di contatto.
3. Le probabili conseguenze.
4. Le misure adottate o proposte, comprese quelle per attenuare gli effetti negativi.

Un valore non ancora noto viene indicato come tale, con la data entro cui lo sarà.

## Cosa ricevono i clienti

Quando un incidente riguarda un'organizzazione:

- Ogni fase arriva come avviso nel portale e come email a proprietari, admin e al contatto di sicurezza. Le preferenze di notifica non si applicano, perché si tratta di comunicazioni di sicurezza.
- Un banner nel portale rimanda alla pagina dell'incidente, che mostra ogni fase pubblicata.
- Ogni fase offre un bundle STIX 2.1 con gli indicatori di compromissione per gli strumenti di sicurezza.

Un'organizzazione non interessata non riceve nulla. Proprietari e admin impostano il contatto di sicurezza nel portale.

## Segnalazione alle autorità

- **GDPR.** Dove Rediacc è responsabile del trattamento, l'avviso a fasi informa il titolare senza ingiustificato ritardo (art. 33(2)), e il titolare decide se notificare la propria autorità. Dove Rediacc è titolare, notifica all'autorità di controllo competente entro 72 ore ove possibile (art. 33(1)).
- **Cyber Resilience Act.** Dall'11 settembre 2026, l'art. 14 del Regolamento (UE) 2024/2847 richiede a un fabbricante di segnalare una vulnerabilità attivamente sfruttata o un incidente grave al CSIRT designato e all'ENISA tramite la piattaforma unica di segnalazione, con gli stessi passaggi a 24 ore, 72 ore e finale. Un unico record dell'incidente alimenta sia l'avviso al cliente sia la segnalazione.

## Segnalare un sospetto incidente

Chiunque sospetti un incidente che riguarda Rediacc, compreso un cliente che osserva un comportamento inatteso in un componente Rediacc, scrive a [security@rediacc.com](mailto:security@rediacc.com).

## Correlati

- [Policy di divulgazione delle vulnerabilità](/it/docs/security-disclosure-policy)
- [Risposta agli incidenti](/it/docs/incident-response)
- [Report di incidente](/it/docs/incident-reports)
