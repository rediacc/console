---
title: Integrazione SIEM
description: Instrada gli eventi di audit di Rediacc verso Splunk, OpenSearch, Sentinel o qualsiasi SIEM compatibile con OpenTelemetry, e leggi gli stessi eventi nel portale.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: it
sourceHash: "5dfa78d5ae8a4ca6"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Integrazione SIEM

Ogni evento a livello di account (accesso, archivio di configurazione, licenze) e ogni operazione della CLI a livello di macchina (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) viene memorizzato nel registro di audit del server account e anche emesso come record di log OpenTelemetry. Un OpenTelemetry Collector puntato al server account inoltra quei record a Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch o qualsiasi altro SIEM.

La distribuzione di riferimento del collector è nel repository pubblico sotto [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Attributi dei record

L'elenco dei tipi di evento è chiuso, e aggiungerne uno richiede una modifica del codice controllata dalla CI, così chi scrive le regole può fare affidamento sul vocabolario.

| Attributo | Significato |
|---|---|
| `event.domain` | Sempre `rediacc.audit`; filtra su di esso per ignorare gli altri log |
| `event.name` | Il tipo di evento, come `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` e così via |
| `enduser.id` | L'utente che ha avviato l'operazione |
| `organization.id`, `team.id` | Ambito di organizzazione e team |
| `audit.data.*` | Dettagli appiattiti dell'operazione |

## Configurare la pipeline

1. Distribuisci il collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   È in ascolto su `:4318` (OTLP su HTTP) e per impostazione predefinita stampa i record sul proprio output, utile per controllare prima la pipeline.

2. Punta il server account al collector con una variabile d'ambiente, poi riavvia il server. Un server on-premise la imposta nell'ambiente del proprio processo.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. In `config.yaml`, rimuovi il commento da un exporter e usalo al posto di `debug` nella pipeline `logs`, poi riavvia il collector. Il file contiene esempi per OpenSearch, Splunk HEC, AWS CloudWatch Logs e Microsoft Sentinel (tramite l'exporter Azure Monitor). Funziona anche qualsiasi [exporter contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) che accetti log.

Le chiavi sensibili come password, token e segreti vengono oscurate nel collector prima dell'esportazione.

## Regole di rilevamento

Gli eventi si adattano alle regole [Sigma](https://sigmahq.io), che `sigma-cli` converte in query native per ogni SIEM. Questa regola individua un fork di repository fallito:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Affidabilità

L'emissione è di tipo fire-and-forget. L'indisponibilità del collector non blocca né fa fallire mai una richiesta a Rediacc, e ogni evento resta comunque nel registro di audit. Batching e nuovi tentativi nel collector coprono le interruzioni brevi.

## Conformità

La pipeline di audit è un input per i controlli di registrazione degli accessi e monitoraggio come GDPR art. 30, SOC 2 CC6.1 e CC7.2, PCI DSS Req 10 e NIS2 art. 21. Timeline degli incidenti, timer e report a fasi sono funzionalità separate ([Risposta agli incidenti](/it/docs/incident-response)).

## Audit della console

**/account/console/audit** è la vista nel portale delle azioni compiute tramite la console web, per proprietari e admin. Risponde a chi ha eseguito cosa, ed è il controllo più rapido prima di collegare un SIEM.

1. Leggi i record: esecuzioni di comandi, salvataggi di configurazione e policy, step-up e rivelazioni, dal più recente, con ora, tipo, attore, destinazione e dettaglio. Gli attori agente e supporto sono contrassegnati.
2. Filtra per tipo di evento o ID utente dell'attore, e seleziona **Carica altro** per i record più vecchi.
3. Controlla la catena di hash. Ogni giorno risulta integro, rotto o non ancora compattato, e i record illeggibili vengono contati.

Un'organizzazione su un piano senza audit vede un'anteprima dei conteggi giornalieri dei record e un link alla pagina dell'abbonamento.

## Correlati

- [Monitoraggio](/it/docs/monitoring)
- [Forensics](/it/docs/forensics)
- [Modello di sicurezza](/it/docs/security-model)
