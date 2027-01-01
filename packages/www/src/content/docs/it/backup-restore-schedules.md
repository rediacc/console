---
title: "Backup pianificati"
description: "Definisci strategie di backup con nome, associale alle macchine, distribuiscile come pianificazioni sulla macchina ed esegui, ispeziona o annulla i backup."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: it
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Backup pianificati

Una strategia è una pianificazione con nome, con una modalità di backup, un limite di banda facoltativo, filtri sui repository e una policy di retention. Le strategie vengono associate alle macchine, e un deploy trasforma quelle associate in timer pianificati sulla macchina.

Una configurazione comune è una strategia a caldo oraria per ogni repository originale più una settimanale a freddo per i repository che richiedono [snapshot coerenti a livello applicativo](/it/docs/backup-restore-cold). Le celle condivise vengono memorizzate una sola volta.

## Definire una strategia

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Opzione | Effetto |
|--------|--------|
| `--destination <name>` | Un'etichetta per la destinazione. Aggiungi `--target <storeId>` per scegliere uno store, vedi [Destinazioni di backup](/it/docs/backup-destinations) |
| `--cron <expression>` | Pianificazione, come `"0 2 * * *"` |
| `--mode <hot\|cold>` | Modalità di backup |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limiti di caricamento, di lettura del disco e di CPU. `none` azzera gli ultimi due |
| `--include <repos>`, `--exclude <repos>` | Filtri separati da virgole. Impostarne uno azzera l'altro, e `none` azzera un filtro |
| `--include-forks`, `--no-include-forks` | Esegue il backup anche dei fork di ogni repository coperto dalla strategia. Disattivato per impostazione predefinita |
| `--retention <spec>` | Per esempio `last=7,daily=7,weekly=4,monthly=6`. `none` la rimuove. Vedi [Dichiarare una policy](/it/docs/backup-restore-retention#declare-a-policy) per le applicazioni che raggiunge |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Vedi [Backup di livello critico](/it/docs/backup-restore-critical) |
| `--enable`, `--disable` | Attiva o disattiva la strategia |

Un nome sconosciuto viene rifiutato al salvataggio della strategia.

Elenca e ispeziona con `rdc backup strategy list` e `rdc backup strategy show <name>`. Rimuovi con `rdc backup strategy remove <name>`, aggiungi `--unbind` per toglierla da ogni macchina, oppure `--destination <name>` per rimuovere una sola destinazione.

## Originali e fork

Una strategia esegue il backup degli originali. Un fork è una copia su cui lavorare, quindi il suo backup è facoltativo. Senza `--include`, una strategia copre tutto ciò che è sul datastore tranne i fork registrati nella configurazione. Un repository che la configurazione non conosce resta coperto.

| Per il backup di | Usa |
|------------|-----|
| Un originale | `--include orders` |
| Un fork | `--include orders:test` |
| Un originale e i suoi fork | `--include 'orders:*'` |
| Tutti i fork | `--include-forks` |

`--include` limita una strategia ai nomi che elenca. Per aggiungere un solo fork a una strategia che copre tutto, assegna al fork un obiettivo con `--repo-rpo orders:test=24h`, oppure usa una seconda strategia. `--exclude orders` lascia fuori l'originale, e `--exclude 'orders:*'` anche i suoi fork.

Creare, eliminare o promuovere un fork con rdc su un computer aggiorna la pianificazione distribuita. La pianificazione resta com'è quando il comando è stato eseguito tramite il servizio ospitato, quando è in corso un backup o quando i timer non indicano alcun server account. In questi casi rdc lo dice, e `rdc backup schedule -m server-1` la aggiorna. Dopo la promozione l'originale mantiene i suoi backup, ora con i dati promossi.

Quando nella configurazione l'originale viene eliminato o un fork viene rinominato, il fork può diventare un originale che i timer continuano a lasciare fuori. `rdc backup status` nomina un'applicazione di questo tipo e termina con codice 1.

Una pianificazione distribuita con rdc 4.0.1 esegue il backup anche dei fork. Esegui `rdc backup schedule -m server-1` una volta dopo l'aggiornamento, dalla configurazione che l'ha distribuita. L'esecuzione stampa prima gli originali che restano e i fork che vengono lasciati fuori, e `--dry-run` stampa le stesse cose senza modificare nulla. I fork di cui fino ad allora si eseguiva il backup vengono nominati in un avviso, con i loro id, perché un'altra configurazione può avere uno di essi come originale. Gli snapshot già memorizzati non vengono eliminati.

Aggiorna rdc su ogni computer che condivide la configurazione prima di usare `--include-forks`: rdc 4.0.1 scarta questa impostazione quando salva la configurazione.

## Associare e distribuire

Una strategia non associata ad alcuna macchina non viene mai distribuita. L'associazione modifica solo la configurazione locale, quindi la macchina resta intatta fino a un deploy.

1. Associa: `rdc backup strategy bind hourly-hot --machine server-1`. Annulla con `unbind`.
2. Anteprima: `rdc backup schedule -m server-1 --dry-run`. Elenca ogni strategia come `created`, `updated`, `unchanged` o `removed`.
3. Distribuisci: `rdc backup schedule -m server-1`. Ripeti dopo ogni modifica a una strategia o a un'associazione. Dopo che l'ultima strategia è stata disabilitata o dissociata, questo comando rimuove i timer dalla macchina. Fino ad allora continuano a girare. Il comando chiede prima conferma, perché così si fermano tutti i backup pianificati su quella macchina, e i timer di un'altra configurazione possono sembrare uguali. Uno script lo conferma con `--adopt-origin`.

Il deploy tocca solo le pianificazioni il cui contenuto è cambiato, quindi una ripetizione non fa nulla. Se è in corso un backup per una strategia che sta per cambiare, il deploy si ferma con un suggerimento di annullarlo oppure di passare `--force`, che applica la modifica al tick successivo senza terminare l'esecuzione. `--reset-failed` azzera il registro della macchina delle esecuzioni fallite in precedenza dopo un deploy riuscito, ed è disattivato per impostazione predefinita così gli errori precedenti restano visibili agli avvisi.

Il deploy confronta i nuovi timer con quelli sulla macchina. Indica ogni originale di cui si farebbe il backup meno spesso, con l'intervallo più lungo o il numero di backup a settimana, prima e dopo. Più backup entro un'ora contano come uno. Una persona viene avvisata e il deploy prosegue, mentre un agente IA viene rifiutato. Un orario impostato sulla macchina stessa, con `systemctl edit`, resta in vigore e non viene confrontato.


## Eseguire, ispezionare e annullare

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` avvia subito un backup, anche quando non sono distribuiti timer. `status` mostra timer, risultati recenti e una riga per destinazione, e nomina ogni repository il cui backup proprio si è fermato. Un fork che nessuna pianificazione copre viene elencato come facoltativo e non conta come problema. Ometti il nome della strategia per agire su tutte.

## Tenere i repository grandi fuori dalle strategie frequenti

Un repository grande e interamente rigenerabile, o uno il cui backup durerebbe più dell'intervallo, va in una strategia settimanale tramite `--include`, perché un'esecuzione troppo lunga fa perdere ogni scatto del timer durante il suo svolgimento ([Snapshot a freddo](/it/docs/backup-restore-cold)). Spesso basta fare il backup solo dei sorgenti grezzi.

## Spazio del pool e interruzioni

Ogni esecuzione parte da uno snapshot momentaneo del datastore, quindi i dati restano coerenti mentre i repository continuano a scrivere. Finché l'esecuzione non termina, quello snapshot blocca blocchi condivisi, perciò eliminazioni e [trim](/it/docs/repositories-storage#reclaim-space-with-trim) liberano meno spazio. Il [report sullo stato dello storage](/it/docs/monitoring#storage-health) mostra quanto è bloccato. Un arresto o un riavvio interrompe il trasferimento, e l'esecuzione successiva prosegue dalle celle già memorizzate.

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Destinazioni di backup](/it/docs/backup-destinations)
- [Retention e storage](/it/docs/backup-restore-retention)
