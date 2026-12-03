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
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

Logi jätkub üle kontrollpunkti ja taastamise. Piira selle suurust käsuga `logrotate`:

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

Kasutajapõhised andmejuured kogunevad pikalt töötavatele hostidele. Vaata eelvaates ja seejärel eemalda need, mille deemon on kadunud ja mis on lävendist (vaikimisi 30 päeva) vanemad:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Igapäevaseks käivitamiseks ajasta käsk systemd taimeriga (`OnCalendar=daily`, `Persistent=true`), mille teenus täidab teise käsu.

## Kasutaja keskkonna peatamine

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Seotud

- [Hub](/et/docs/hub)
- [Hubi seadistus](/et/docs/hub-configuration)
- [Hubi OAuth](/et/docs/hub-oauth)
- [Varundamine ja taastamine](/et/docs/backup-restore)
