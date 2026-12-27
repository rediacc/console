---
title: "Hubi tegevus"
description: "Jälgi Hubi keskkondi töölaua ja auditilogiga ning puhasta maha jäetud kasutajaandmed."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: et
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hubi tegevus

See leht katab töötava Hubi igapäevatööd: töölaud, auditilogi ja maha jäetud kasutajaandmete puhastus. Paigaldamise kohta vaata [Hub](/et/docs/hub).

## Töölaud

Igal kasutajal on töölaud aadressil `/_hub/dashboard` Hubi domeenil. See näitab töötavaid keskkondi koos olekuga ja mallidega, ühe klõpsuga linke igale marsruudile, jõudeoleku taimereid ning kasutajapõhist kettakasutust, konteinerite ja tõmmiste arvu. Statistika uueneb umbes iga 30 sekundi järel.

## Auditilogi

Iga kasutaja algatatud konteineri- või tõmmisesündmus kasutajapõhisel deemonil (create, start, stop, destroy, kill, pull, push) lisatakse ühe JSON-reana faili `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Logi jätkub, kui konteiner eemaldatakse ja luuakse uus. Piira selle suurust käsuga `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Maha jäetud andmete puhastamine

Kasutajapõhised andmejuured kogunevad pikalt töötavatele hostidele. Vaata eelvaates ja seejärel eemalda need, mille deemon on kadunud ja mis on lävendist (vaikimisi 30 päeva) vanemad. Ka neis olevad tõmmised eemaldatakse:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Igapäevaseks käivitamiseks ajasta teine käsk hosti ajastajaga, näiteks cron. `--max-age` võtab tunde, päevi või nädalaid, näiteks `12h`, `30d` või `2w`, kuid mitte `0`.

## Kasutaja keskkonna peatamine

[Töölaual](#dashboard) on igal keskkonnal nupp **Stop**. Kasutajad peatavad oma keskkonna. Administraator näeb kõiki keskkondi ja saab peatada igaühe. Peatamine lõpetab töötavad protsessid. Tööruum ja kodukaust jäävad alles, välja arvatud [ajutises režiimis](/et/docs/hub-configuration#ephemeral-mode).

Administraatorite määramiseks pane muutujasse `HUB_ADMIN_USERS` failis `hub/.env` nende kasutajanimed, komadega eraldatud, ja taaskäivita Hub masinas:

```bash
sudo systemctl restart rediacc-hub
```

Taaskäivitus keskkondi ei peata ja kasutajad jäävad sisselogituks.

Root saab töötada ka Hubi masinas, ilma sisselogimiseta. Kui Hub kuulab muul pordil kui 7112, lisa `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Kasutaja eemaldamine pakkuja juures hakkab kehtima järgmisel sisselogimisel. `signout` lõpetab ligipääsu kohe ja sulgeb avatud terminalid, kuid keskkond töötab edasi kuni käsuni `stop` või jõudeoleku ajalõpuni. Logi kasutaja enne peatamist välja, sest sisselogitud kasutaja järgmine päring käivitab keskkonna uuesti.

`HUB_ADMIN_USERS`, need kolm käsku ja `--max-age` päevades või nädalates vajavad Rediacci agenti, mis on uuem kui 4.0.1. `rdc machine setup <machine>` uuendab seda.

## Seotud

- [Hub](/et/docs/hub)
- [Hubi seadistus](/et/docs/hub-configuration)
- [Hubi OAuth](/et/docs/hub-oauth)
- [Varundamine ja taastamine](/et/docs/backup-restore)
