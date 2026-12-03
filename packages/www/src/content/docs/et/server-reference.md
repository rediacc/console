---
title: "Serveri viide"
description: "Kataloogipaigutus, systemd teenused ja igapäevased töövood Rediacci serveris otse töötamiseks."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: et
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Serveri viide

See leht kirjeldab, milline Rediacci server SSH kaudu välja näeb: kus failid asuvad, millised teenused töötavad ja kuidas tavalisi ülesandeid teha. Enamik tööd tehakse töökohast käsuga `rdc`. Otsene serveriligipääs on silumiseks. Arhitektuuri kohta vaata [Arhitektuur](/et/docs/architecture) ja kahe tööriista erinevuse kohta [rdc vs renet](/et/docs/rdc-vs-renet).

## Kataloogipaigutus

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` on hoidla võrgu ID, mida näitab `renet list repositories`.

## Systemd teenused

Igal hoidlal on need üksused:

| Üksus | Otstarve |
|---|---|
| `rediacc-docker-{id}.service` ja `.socket` | Eraldatud Dockeri deemon ja selle pesa |
| `rediacc-loopback-{id}.service` | Loopback-IP aliased |
| `rediacc-k3s-{id}.service` | Klastri sõlm (ainult klastri hostidel) |

Kõigi hoidlate jagatud:

| Üksus | Otstarve |
|---|---|
| `rediacc-router.service` | Marsruudi avastamine |
| `rediacc-autostart.service` | Haagib hoidlad alglaadimisel |
| `rediacc-autostart-reconcile.timer` | Iga mõne minuti järel käivitab uuesti automaatkäivituse hoidlad, mis maha kukkusid |

## Tavalised ülesanded

Kõik `renet` käsud vajavad juurõigusi. `renet compose` ja `renet docker` vajavad enne läbiantavaid argumente `--`.

### Käsu käivitamine konteineris

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Teenuste uuesti loomine pärast konfiguratsioonimuudatust

Käivita kataloogist, mis sisaldab faili `docker-compose.yml`:

```bash
sudo renet compose -- up -d
```

Muutunud konteinerid luuakse uuesti.

### Leia, milline deemon konteinerit käitab

```bash
renet list containers
```

Sama Dockeri pesa on otse kättesaadav käsuga `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Hoidla loomine ja käivitamine

1. Loo see. Hoidlad on vaikimisi krüptitud:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Lisa haakepunkti `docker-compose.yml`, `Rediaccfile` ja `.rediacc.json`.
3. Käivita see:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Näpunäited

- Käivita compose kataloogist, mis sisaldab faili `docker-compose.yml`.
- Ära muuda kunagi `.rediacc.json` pesamääranguid pärast juurutust.
- Kasuta `/run/rediacc/...` pesateid, mitte pärand-`/var/run/` teid.
- Käivita aeg-ajalt `renet prune --dry-run`, et leida orvuks jäänud võrgud ja IP-d.
- Tee enne riskantseid muudatusi varukoopia hetktõmmis (`rdc backup snapshot`).
- Hoidla salasõna kaotamine tähendab selle andmete kaotamist.

## Seotud

- [Serveri viide: käsud](/et/docs/server-reference-commands)
- [Serveri viide: salvestus](/et/docs/server-reference-storage)
- [Võrgundus](/et/docs/networking)
- [Hub](/et/docs/hub)
