---
title: "Serveri viide"
description: "Kus hoidla failid asuvad, millised taustateenused hoiavad hoidlad töös ja igapäevased ülesanded Rediacci serveris."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: et
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Serveri viide

See leht katab, mida Rediacci server pakub, kui ülesanne vajab enamat kui igapäevased `rdc` käsud: kus hoidla failid asuvad, mis hoiab hoidlad töös ja kuidas tavalisi ülesandeid teha. Enamik tööd tehakse töökohast käsuga `rdc`. Üldise disaini kohta vaata [Arhitektuur](/et/docs/architecture) ja Rediacci kahe osa kohta [CLI ja serveriagent](/et/docs/cli-and-server-agent).

## Kataloogipaigutus

Andmehoidla hoiab kõiki masina hoidlaid, vaikimisi asukohas `/mnt/rediacc`. Hoidla failid on loetavad ainult siis, kui hoidla on haagitud, ja käsuga `rdc term connect my-app` avatud kest käivitub selle sees. Igal teenusel on oma kataloog:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Ka Dockeri kujutised, köited ja konteinerite andmed salvestatakse hoidla sisse, nii et need on koos sellega krüptitud ning liiguvad sellega kaasa varukoopiates ja hargnemistes.

## Systemd teenused

Rediacci agent töötab masinas taustateenustena ega vaja tavatöös tähelepanu. Need:

- Käitavad iga haagitud hoidla jaoks ühte eraldatud Dockeri deemonit.
- Hoiavad pöördproksi marsruudid töötavate konteineritega kooskõlas.
- Haagivad automaatkäivituse hoidlad alglaadimisel ja käivitavad iga mõne minuti järel uuesti kõik automaatkäivituse hoidlad, mis maha kukkusid.

`rdc machine status server-1` näitab neid ja `rdc machine health server-1` teatab teenusest, mis ei tööta. Pärast uuendust viib `rdc machine restart-services server-1` need uuele versioonile. Vaata [Automaatkäivitus](/et/docs/services-autostart).

## Tavalised ülesanded

### Käsu käivitamine konteineris

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Teenuste uuesti loomine pärast konfiguratsioonimuudatust

Käivita töökohast uuesti `rdc repo up`:

```bash
rdc repo up my-app
```

Muutunud konteinerid luuakse uuesti. Hoidla kestas teeb `renet compose -- up -d`, käivitatuna kataloogist, mis sisaldab faili `docker-compose.yml`, sama ühe teenuse jaoks.

### Leia, milline deemon konteinerit käitab

```bash
rdc machine status server-1
```

Aruanne loetleb iga hoidla koos selle konteineritega. `rdc repo status my-app` kitsendab selle ühele hoidlale.

### Hoidla loomine ja käivitamine

1. Loo see. Hoidlad on vaikimisi krüptitud:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Lisa hoidlasse `docker-compose.yml` ja `Rediaccfile`.
3. Käivita see:

   ```bash
   rdc repo up my-app
   ```

## Näpunäited

- Käivita compose kataloogist, mis sisaldab faili `docker-compose.yml`.
- Ära muuda kunagi pärast juurutust teenuse aadressipesa failis `.rediacc.json`.
- Käivita aeg-ajalt `rdc machine prune server-1 --dry-run`, et leida järelejäänud ressursse.
- Tee enne riskantseid muudatusi varukoopia hetktõmmis (`rdc backup snapshot`).
- Hoidla salasõna kaotamine tähendab selle andmete kaotamist.

## Seotud

- [Serveri viide: käsud](/et/docs/server-reference-commands)
- [Serveri viide: salvestus](/et/docs/server-reference-storage)
- [Võrgundus](/et/docs/networking)
- [Hub](/et/docs/hub)
