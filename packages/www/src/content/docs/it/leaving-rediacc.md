---
title: "Lasciare Rediacc"
description: "Porta via ogni applicazione con i suoi dati, le sue chiavi e la sua configurazione, ed eseguila con un normale Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: it
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Lasciare Rediacc

Questi passaggi spostano un'applicazione su un server Linux senza Rediacc. Nel frattempo le applicazioni continuano a funzionare sulle loro macchine. Esegui i passaggi 1 e 2 prima della fine del piano a pagamento. Valgono per i repository Docker sullo storage locale predefinito, non per i repository Kubernetes o Ceph. Gli snapshot in un tuo bucket si possono leggere solo con un account Rediacc aperto, quindi scaricali prima.

- Il nuovo server ha bisogno di Docker con Compose e di `cryptsetup`. Porta lì l'immagine su un'unità esterna, oppure copiala con `rsync --sparse`.
- L'unità deve avere spazio per l'immagine, che può raggiungere la dimensione intera del repository. Il nuovo server deve averne anche per i file estratti.
- I comandi usano il tag `latest` e la configurazione `rediacc`. Un altro tag sostituisce `latest` nei puntatori e nei nomi dei file. Per un'altra configurazione aggiungi `--config <name>`; il suo file è `<name>.json`.

## 1. Salvare la configurazione e le chiavi

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` scarica la configurazione più recente e la conserva su questo dispositivo. Saltalo se la configurazione non è mai stata nell'[archivio di configurazione](/it/docs/config-storage).
2. Copia `~/.config/rediacc/rediacc.json` in un luogo sicuro. Contiene in chiaro le chiavi SSH, la chiave del disco di ogni repository e i segreti salvati.
3. Gli altri due comandi mostrano la chiave del disco di un repository, cioè il campo `credential`, e i suoi segreti. Conserva entrambi in un gestore di password. Richiedono un terminale interattivo.
4. Con una password principale, i segreti nel file restano cifrati e i comandi qui sopra la chiedono. `rdc config master-password remove` converte il file in chiaro.

## 2. Copiare l'applicazione e i suoi dati

L'applicazione è ferma solo mentre la sua immagine viene copiata.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Riavvia l'applicazione con `rdc repo up my-app`, l'ultimo comando qui sopra. La copia è `server-1/my-app.latest.<time>.img` sull'unità, e le modifiche successive non vi sono comprese. Per lo spostamento definitivo, esegui ancora i primi due comandi e lascia ferma l'applicazione. Ogni esecuzione scrive un proprio file. Con `--update` invia solo le differenze, e la nuova copia sostituisce la precedente.

Per stati precedenti, scarica anche i backup ospitati. `rdc backup manifests -o json` mostra gli ID, ciascuno con il suo repository e la sua macchina:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Ogni snapshot riceve un proprio file, `my-app.latest.<snapshot>.img`, quindi una sola cartella può contenerli tutti. Token e opzioni sono in [Download dei backup](/it/docs/backup-download).

## 3. Aprire la copia senza Rediacc

L'immagine è un normale disco Linux cifrato. Su qualsiasi server Linux con `cryptsetup`, apri il file più recente e inserisci la chiave del disco del passaggio 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` mantiene i proprietari dei file, necessari ai database. Un'immagine scaricata con `--store` si trova direttamente nella cartella indicata con `--to`, senza la cartella della macchina.

## 4. Avviarla con un normale Docker

Adatta prima il file compose:

1. Aggiungi `ports:` a ogni servizio che deve essere raggiungibile. Prima se ne occupava il proxy di Rediacc.
2. Sostituisci le variabili impostate da Rediacc, come `SERVICE_IP`, `DB_IP` e altri nomi `<SERVICE>_IP`, e `REDIACC_*`. Usa il nome del servizio per connetterti e `0.0.0.0` per l'ascolto.
3. Sostituisci ogni variabile `REDIACC_SECRET_<KEY>` e, sotto `secrets:`, ogni percorso di file fornito da Rediacc con un `.env` o un file di segreto dell'applicazione.
4. Sposta i volumi con nome. I loro dati sono in `.rediacc/docker/data/volumes/<volume>/_data`.
5. Esegui a mano ciò che `up()` nel Rediaccfile fa prima di avviare i container.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Leggi l'output di `docker compose config` prima dell'avvio. Avvisa per ogni variabile non impostata. Compose parte comunque e usa un valore vuoto, anche per un segreto dimenticato.

I nomi dei servizi continuano a funzionare tra i container. Poi punta il dominio al nuovo server, con un reverse proxy a tua scelta per HTTPS.

## Cosa succede dopo la fine del piano

| Cosa | Dopo la fine |
|---|---|
| Applicazioni in esecuzione | Continuano a funzionare e si possono riavviare. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations) |
| Rinnovi delle licenze | Continuano, qualunque sia il numero di macchine |
| Backup ospitati | Nessun nuovo backup. Ripristino e download funzionano per 30 giorni, poi i backup vengono eliminati. I promemoria arrivano via email |
| Backup in un tuo bucket | I file restano nel bucket, ma solo un account Rediacc aperto può leggerli. Scaricali come nel passaggio 2, con `--from <store-id>` |
| Account chiuso | Il proprietario può ripristinarlo per 30 giorni. Poi l'account e i suoi dati vengono eliminati, archivio di configurazione compreso |
