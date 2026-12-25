---
title: "Rețeaua serviciilor"
description: "Cum primesc serviciile propriile adrese IP, cum se găsesc containerele după nume și cum se comportă politicile de repornire."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: ro
sourceHash: "3cc17f5ccb1ce400"
---

# Rețeaua serviciilor

Fiecare depozit primește propriul interval de adrese private, iar fiecare serviciu primește propria adresă din el. Serviciile din depozite diferite pot folosi aceleași porturi fără conflicte și nu pot ajunge unele la altele. Pentru expunerea serviciilor prin reverse proxy, vedeți [Rețea](/ro/docs/networking).

## Harta serviciilor

`.rediacc.json` din rădăcina depozitului asociază fiecărui nume de serviciu un **slot**, iar fiecare slot este o adresă din intervalul depozitului:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Fișierul nu trebuie scris de mână. `rdc repo up` caută în fiecare director care are un Rediaccfile un fișier compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` sau `compose.yaml`), adaugă serviciile noi în următorul slot liber și salvează rezultatul.

Un depozit conține cel mult 61 de servicii (sloturile de la 0 la 60). Un slot își păstrează adresa pe toată durata de viață a depozitului, deci nu schimbați alocarea sloturilor după implementare.

Fiecare adresă este exportată către Rediaccfile ca `{SERVICE}_IP`, cu numele scris cu majuscule și cu cratimele transformate în liniuțe de subliniere: `listmonk-app` devine `LISTMONK_APP_IP`.

## Folosirea serviciilor în compose

`renet compose`, comanda cu care un Rediaccfile pornește serviciile, setează rețeaua gazdei pentru fiecare serviciu. Nu adăugați de mână `network_mode: host`. Un serviciu poate asculta pe `0.0.0.0` sau `localhost` și tot ajunge pe propria adresă. Ca să vă conectați la alt serviciu, folosiți **numele serviciului**, care se rezolvă la adresa corectă, inclusiv în forkuri.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Nu puneți `${POSTGRES_IP}` în șirurile de conexiune salvate în baze de date sau în fișiere de configurație. Astfel se fixează o adresă IP brută, se strică izolarea forkurilor și validarea eșuează.

Forkurile primesc rute sub subdomeniul părintelui, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Domeniile personalizate sunt omise pentru forkuri.

## Politici de repornire

`restart: always`, `unless-stopped` și `on-failure` pot rămâne fără grijă în compose. Rediacc le înlocuiește cu `restart: no` pe containerele pornite, ca repornirea proprie a Docker să nu poată relua un container dintr-o stare veche în timpul creării unui punct de control sau al restaurării. Valoarea inițială este salvată în `.rediacc.json`, sub `services.<name>.restart_policy`, iar un watchdog la nivel de sistem repornește containerele oprite conform ei.

- Watchdogul așteaptă 30 de secunde după o oprire, ca să nu intre în conflict cu un operator care tocmai a rulat `docker stop`.
- `on-failure` repornește numai după un cod de ieșire diferit de zero. O oprire curată (ieșire 0) nu este un eșec și containerul rămâne oprit.
- Containerele oprite intenționat pentru un backup la rece sunt repornite după aceea, indiferent de politica lor.
- `docker inspect` afișează întotdeauna `no`. Intenția reală este politica salvată în `.rediacc.json`.
- O politică salvată care nu mai este actuală se corectează dacă rulați din nou `rdc repo up`, care recreează containerul.

## Rețeaua bridge este dezactivată

Daemonul Docker al unui depozit nu are o rețea bridge. Un `docker run <image>` simplu într-un shell de depozit pornește, dar containerul nu are DNS și nici acces spre exterior, pentru că altfel ar ocoli izolarea dintre depozite. Pentru servicii folosiți `renet compose`. Pentru depanare ocazională, adăugați `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Pagini conexe

- [Servicii](/ro/docs/services)
- [Rețea](/ro/docs/networking)
- [Backup și restaurare](/ro/docs/backup-restore)
