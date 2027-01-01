---
title: "Risposta agli incidenti: indagare, dichiarare e preservare le prove"
description: "Apri un'indagine su un repository o una macchina, verifica le prove, dichiara un incidente per congelarle e avviare i timer di 24 ore e 72 ore, ed esportalo con rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: it
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# Risposta agli incidenti

Questo flusso di lavoro riguarda un incidente all'interno dei repository del cliente. Legge i record descritti in [Forensics](/it/docs/forensics). Sugli account ospitati da Rediacc, questi record sono previsti e non sono ancora disponibili. Gli incidenti nei sistemi di Rediacc seguono invece la [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response).

## Accesso

L'indagine richiede un piano a pagamento e il ruolo di proprietario o admin. Aprire un'indagine richiede una nuova autenticazione recente. L'indagine resta poi aperta per 60 minuti. Ogni visualizzazione viene registrata nell'audit. Il supporto Rediacc vede i dati solo con una concessione emessa dal cliente, che dura al massimo 7 giorni e può essere revocata in qualsiasi momento.

Le letture dalla CLI richiedono l'ambito `forensics:read`, mentre dichiarare e chiudere richiedono `incident:manage`. Proprietari e admin ottengono entrambi dopo un'approvazione elevata nel browser, nel portale.

## Leggere la timeline

**Indaga** nel portale chiede prima un'app o un server e un periodo. L'elenco segnala quelli che non hanno inviato record. La pagina di un'app e la pagina di un server hanno un pulsante **Indaga** che porta direttamente alla loro cronologia.

La pagina Investigate unisce un repository o una macchina in una timeline di eventi di audit, esecuzioni, flussi di rete, aperture di file e anomalie, per una finestra fino a 31 giorni. Un intervallo senza prove compare come riga di vuoto, con il nome della macchina e il motivo. Gli stessi dati sono disponibili dalla CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` e `--until` accettano un istante ISO 8601 oppure un intervallo a ritroso da adesso, come `90m`, `24h` o `7d`. La finestra predefinita sono le ultime 24 ore.

## Verificare le prove

**Verifica le prove** ricalcola nel browser le catene di hash della finestra ed elenca ogni vuoto e modifica. Le prove oltre 2 GiB sono troppo grandi per il browser, quindi vanno verificate da una directory:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Il comando termina con `1` quando trova un vuoto o una modifica. `--machine-key` fornisce una chiave di macchina di 64 caratteri dall'esterno della directory e si può ripetere.

## Dichiarare un incidente

Dichiarare congela le prove: l'incidente viene registrato con la sua finestra, chi lo dichiara e il momento della presa di conoscenza, la finestra viene protetta dalla rimozione, il repository viene clonato come snapshot con tag `incident-<id>` e la cattura passa a `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Tre timer partono dalla presa di conoscenza, che può essere fissata prima della dichiarazione e mai dopo:

| Timer | Scadenza |
|---|---|
| Preallarme | 24 ore dopo la presa di conoscenza |
| Notifica | 72 ore dopo la presa di conoscenza |
| Report finale | Un mese di calendario dopo la notifica |

`rdc incident status [id]` mostra ogni timer come in attesa, in scadenza entro 6 ore, in ritardo o fatto.

Un passaggio fallito sulla macchina conserva il record, termina con `1` e indica il comando che ripete solo i passaggi falliti:

```bash
rdc incident declare mail --resume <id>
```

`--resume` mantiene la finestra e la presa di conoscenza originali, quindi esclude `--since`, `--until` e `--aware-at`.

## Esportare le prove

```bash
rdc incident export <id> --out ./incident-evidence
```

L'esportazione contiene il record dell'incidente, la timeline e i file grezzi delle prove. Le catene vengono verificate durante l'operazione, con il risultato in `verification.json`. Il comando termina con `1` quando le prove mostrano un vuoto o una modifica. Con `--stage`, scrive invece un report firmato ([Report di incidente](/it/docs/incident-reports)).

## Chiudere un incidente

```bash
rdc incident close <id>
```

La protezione delle prove termina 30 giorni dopo la chiusura.

## Correlati

- [Forensics](/it/docs/forensics)
- [Report di incidente](/it/docs/incident-reports)
- [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response)
