---
title: "Report di incidente: a fasi, firmati e verificabili"
description: "Genera il preallarme, la notifica e il report finale di un incidente in JSON, STIX 2.1 o PDF, firmati e verificabili, con i campi mappati su NIS2 e GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: it
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# Report di incidente

Un incidente dichiarato ([Risposta agli incidenti](/it/docs/incident-response)) produce tre report a fasi da presentare a un'autorità di controllo. I report sono previsti e non sono ancora disponibili sugli account ospitati da Rediacc. Rediacc genera i documenti a partire dalle prove. Stabilire se un incidente sia significativo o notificabile resta una valutazione del cliente, e ogni report lo dichiara. Rediacc non presenta nulla per conto del cliente.

## Fasi

Ogni fase riprende le sezioni di quella precedente.

| Fase | Scadenza | Aggiunge |
|---|---|---|
| Preallarme | 24 ore dalla presa di conoscenza | Intestazione, timeline, indicatori di compromissione, sospetto impatto doloso e transfrontaliero |
| Notifica | 72 ore dalla presa di conoscenza | Valutazione iniziale, impatto sui dati e tecniche ATT&CK |
| Finale | Un mese di calendario dopo la notifica | Causa radice e misure di mitigazione |

Il report finale segue una notifica, quindi genera prima la notifica. Ogni fatto indica come è noto: osservato nelle prove, inserito dal cliente o dedotto. Un fatto dedotto riporta un livello di confidenza e un motivo. La valutazione, le categorie di dati, gli Stati membri, la causa sospetta, le azioni intraprese, il punto di contatto e le tecniche vanno inseriti nella pagina dell'incidente prima della generazione.

## Generare un report

Dove i report sono disponibili, si generano così:

1. Apri la pagina dell'incidente e compila gli input del cliente per la fase.
2. Scarica la fase nel formato necessario, oppure esegui:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` vale solo con `--stage` e per impostazione predefinita è `json`. Il file prende il nome dall'id del report.

| Formato | Uso |
|---|---|
| JSON | La forma canonica e verificabile |
| STIX 2.1 | Un bundle di indicatori per gli strumenti di threat intelligence |
| PDF | Un documento leggibile con l'avvertenza, un codice QR e l'hash del report in ogni piè di pagina |

I report PDF sono disponibili in tutte le lingue del sito web.

## Verificare un report

Ogni report è firmato, quindi qualsiasi modifica successiva alla firma viene rilevata. Esistono tre controlli:

- **Pagina di verifica.** Il codice QR del PDF apre `/account/verify/report/<id>`. Il controllo avviene nel browser e non viene caricato nulla. Un file JSON viene controllato per intero. Un PDF può solo essere associato al proprio hash del report, quindi verifica il JSON da cui deriva.
- **CLI.** Per un report JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Il comando termina con `1` quando il contenuto o la firma non corrispondono.
- **Marcatura delle prove.** All'interno di ogni report, l'esito di **Verifica le prove** per la finestra.

## Mappa dei campi

Ogni campo dei report è mappato su NIS2 art. 23(4) e sul GDPR art. 33(3), così il contenuto si riporta senza doverlo riscrivere. Il modello DORA per gli incidenti gravi (Regolamento di esecuzione (UE) 2025/302, allegato I) è un set di report a sé, con campi numerati propri, e non deriva dalle fasi NIS2. Per esempio, il momento della presa di conoscenza corrisponde a NIS2 art. 23(4)(a) e GDPR art. 33(1), e la cronologia all'art. 23(4)(d) e all'art. 33(3)(a). Un campo senza corrispondente in un regime ne spiega il motivo.

## Cosa non afferma un report

- Un record di flusso dimostra volume e destinazione, non il contenuto.
- Stabilire se l'incidente sia significativo o notificabile è una valutazione del cliente.

## Correlati

- [Risposta agli incidenti](/it/docs/incident-response)
- [Forensics](/it/docs/forensics)
- [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response)
