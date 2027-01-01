---
title: "Forensics: prove dall'interno di un repository compromesso"
description: "Registra flussi di rete e aperture di file sensibili per repository a un livello di cattura a scelta, conservati come prove firmate e concatenate che sopravvivono a una compromissione."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: it
sourceHash: "a4fb641949a85020"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Forensics

La forensics risponde a due domande dopo la compromissione di un software all'interno di un repository: quando sono stati sottratti i dati e quali. Rediacc non può chiudere una falla nel software di terze parti, quindi registra prove che sopravvivono alla compromissione. Un collector sulla macchina scrive i record fuori dal repository, e vengono inviati a uno storage che gli amministratori del cliente non possono modificare. Sugli account ospitati da Rediacc, questo storage è previsto e non è ancora disponibile, quindi lì non viene conservato alcun record.

Le prove dimostrano volume, destinazione e tempi, non il contenuto. Le leggono il [flusso di lavoro degli incidenti](/it/docs/incident-response), mentre i [report di incidente](/it/docs/incident-reports) le trasformano in documenti firmati per un'autorità di controllo.

## Cosa viene registrato

La cattura è per repository.

| Record | Contenuto |
|---|---|
| Flusso di rete | Ora, processo, indirizzo e porta di destinazione, protocollo, byte in uscita e in ingresso, nome DNS, ASN e paese quando noti |
| Apertura di file | Ora, processo e percorso, per un percorso presente nell'elenco sensibile |
| Heartbeat | Un marcatore firmato in ogni batch, così un collector fermo compare come un vuoto e non come silenzio |

L'elenco sensibile predefinito copre file `.env`, chiavi, certificati, database di password e dump di database. Un repository può estendere o sostituire l'elenco. Payload e contenuto dei file non vengono mai registrati.

## Impostare il livello di cattura

Ogni repository ha un solo livello. Un livello più alto registra tutto ciò che registra uno più basso.

| Livello | Registrato |
|---|---|
| `basic` | Un riepilogo ogni 5 minuti per destinazione, porta e protocollo |
| `standard` | Un record di flusso al minuto, con processo e nome DNS |
| `full` | Standard, più le aperture di file su percorsi sensibili |

```bash
rdc forensics level mail standard
```

Il livello è limitato a quanto incluso nel piano, e un piano senza quota di forensics non registra nulla. La forensics è riservata ai piani a pagamento, e un upgrade parte senza cronologia. La quota di forensics di un piano è un quarto della sua quota di storage per i backup ([Prezzi](/it/pricing)).

Un repository il cui traffico in uscita sale ben oltre la propria norma passa automaticamente a `full` per 24 ore ([Forensics: rilevamento](/it/docs/forensics-detection)).

## Quota e retention

Quando la quota è piena, vengono rimossi per primi i record più vecchi. Gli ultimi 7 giorni sono bloccati e non vengono mai rimossi. Se i soli record bloccati superano la quota, i nuovi batch vengono rifiutati, e il livello scende a `basic` quando l'acquisizione prevista non entrerebbe. Proprietari e admin ricevono una notifica all'80 per cento della quota, al passaggio a `basic` e a un rifiuto.

Restano conservati fino a 30 giorni dopo la chiusura dell'incidente i record di un incidente dichiarato ([Risposta agli incidenti](/it/docs/incident-response)).

## Integrità

Ogni 30 secondi i record vengono inviati in batch. Ogni batch è firmato dalla macchina e concatenato al precedente, quindi un batch rimosso o modificato spezza la catena. La macchina può aggiungere record ma non sovrascriverli né eliminarli. Durante una perdita di connettività i batch restano in attesa in locale. Anche i file di audit giornalieri sono concatenati allo stesso modo.

`rdc forensics verify` e il pulsante **Verifica le prove** nella pagina dell'indagine ricalcolano le catene ed elencano ogni vuoto o modifica.

## Cosa può leggere Rediacc

Il server dell'account legge destinazioni, porte, nomi dei processi, nomi DNS, conteggi di byte e percorsi dei file sensibili, perché la timeline e il rilevamento ne hanno bisogno. Gli indirizzi dei client in ingresso vengono memorizzati troncati ed eliminati per intero dopo 30 giorni, e la catena continua a risultare valida. Le destinazioni in uscita restano intere, perché sono la prova.

Il cliente legge i record tramite un'indagine, che richiede un piano a pagamento, il ruolo di proprietario o admin e una recente nuova autenticazione. Ogni visualizzazione viene registrata nell'audit. Il supporto Rediacc vede i dati di forensics solo con una concessione a tempo emessa dal cliente. Le condizioni di trattamento sono nell'[accordo sul trattamento dei dati](/it/data-processing-agreement).

## Correlati

- [Forensics: rilevamento](/it/docs/forensics-detection)
- [Risposta agli incidenti](/it/docs/incident-response)
- [Report di incidente](/it/docs/incident-reports)
