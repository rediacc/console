---
title: "Snapshot a freddo"
description: "Ferma un repository attorno al congelamento in modo che l'immagine memorizzata sia coerente a livello applicativo, e cosa rifiuta un'esecuzione a freddo."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: it
sourceHash: "2836918c2216fdac"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Snapshot a freddo

Uno snapshot a caldo è coerente in caso di crash: è lo stato dopo un'interruzione di corrente, senza alcuna indisponibilità. La maggior parte dei database e delle code si ripristina da esso. Uno snapshot a freddo ferma i container del repository prima del congelamento, così l'applicazione apre l'immagine senza dover prima eseguire un recupero. Il freddo scambia una breve interruzione con questa garanzia.

```bash
rdc backup snapshot my-app --cold
```

## Cosa fa un'esecuzione a freddo

Per ogni repository selezionato:

1. Ferma i suoi container tramite l'hook `down()` del Rediaccfile.
2. Scarica il repository su disco.
3. Conferma che i container si siano fermati.
4. Crea una copia istantanea del repository in quel momento.
5. Riavvia i container.

Il caricamento inizia solo dopo che ogni repository è tornato attivo. L'interruzione è quella di arresto e avvio, e non cresce con la dimensione del repository, perché la copia richiede lo stesso istante qualunque sia la dimensione. Un repository senza container in esecuzione viene fotografato senza alcuna interruzione.

Arresto e avvio tipici per repository: 5-15 s per uno piccolo, 20-45 s per un'app web con cache, 60-120 s per un database con code e posta. Il riavvio dei repository avviene in parallelo, quindi il tempo complessivo dell'esecuzione dipende dall'host.

## Cosa rifiuta un'esecuzione a freddo

Un'esecuzione a freddo non viene mai declassata silenziosamente a caldo.

- **Container che non si sono fermati.** Il repository viene rifiutato. Non riuscire a confermare conta come non fermato.
- **Una licenza illeggibile.** Un repository di questo tipo viene saltato senza essere fermato. Se nessuna è leggibile, l'esecuzione viene rifiutata prima che qualsiasi cosa si fermi.
- **Una seconda esecuzione a freddo sullo stesso datastore.** Un lock occupato la rifiuta subito.

Se un'esecuzione viene interrotta mentre i container sono fermi, vengono riavviati prima dell'uscita, e il ripristino della macchina li riavvia se l'esecuzione non esiste più.

## Controllare il risultato

Se `up()` fallisce dopo lo snapshot, i container vengono riavviati direttamente e un watchdog continua a riprovare finché non sono in esecuzione, qualunque sia la loro policy di riavvio.

1. Esegui `rdc machine status <machine> --containers` e confronta con l'insieme atteso.
2. Leggi l'ultima riga di log dell'esecuzione, `Cold backup: post-snapshot restart summary`. Un `failed_repos` non vuoto indica i repository da ispezionare.

## Pianificazioni sovrapposte

Un'esecuzione che supera l'intervallo della propria pianificazione non ne mette in coda un'altra. Gli scatti del timer durante l'esecuzione vengono scartati, senza allarme e senza recupero, e `Persistent=true` non li riproduce. Controlla `systemctl show <unit> -p ActiveEnterTimestamp` per un servizio in attivazione da più tempo del previsto. Per eseguire ogni ciclo, usa `OnUnitInactiveSec` al posto di `OnCalendar`: avvia ogni esecuzione dopo la fine della precedente e lascia slittare l'ora del giorno.

## Scegliere tra caldo e freddo

| | Caldo | Freddo |
|---|-----|------|
| Coerenza | Coerente in caso di crash | Coerente a livello applicativo |
| Indisponibilità | Nessuna | Arresto e avvio per repository |
| Frequenza | Oraria o più frequente | Giornaliera o settimanale |

Entrambi scrivono sullo stesso chunk store, e i dati presenti in entrambi vengono memorizzati una sola volta. Un repository può avere una strategia a caldo oraria e una a freddo settimanale. Le strategie sono descritte in [Backup pianificati](/it/docs/backup-restore-schedules).

## Correlati

- [Snapshot dei backup](/it/docs/backup-restore-snapshots)
- [Avvio automatico e ripristino](/it/docs/autostart-recovery)
