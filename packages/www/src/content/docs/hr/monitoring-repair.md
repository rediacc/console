---
title: "Nadzor: popravak"
description: "Primijenite sigurne popravke za nalaze o ispravnosti strojeva i repozitorija, postavite razdoblje održavanja i otklonite sudare ACME provjera."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: hr
sourceHash: "c839e2225723c3cc"
---

# Nadzor: popravak

`rdc machine health` samo izvještava. `rdc machine repair` djeluje na nalaze za koje postoji siguran popravak, a zatim ponovno provjerava stroj. Svaki popravak najprije potvrdi da nalaz još postoji, pa drugo pokretanje javlja da nema posla.

## Pokretanje popravka

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Pokrenite s `--dry-run` da vidite što bi se izvršilo.
2. Pokrenite bez te zastavice da primijenite popravke dopuštene prema zadanim postavkama.
3. Pročitajte ponovnu provjeru na kraju. Izlazni kod je `0` kad ništa ne preostaje, `1` kad preostaju upozorenja ili stavke samo za operatera, a `2` kad preostaje pogreška ili kritični nalaz ili popravak nije uspio. Popravak nikad ne završava s kodom `3`.

Svaka radnja zapisuje se u dnevnik stroja pod oznakom `rediacc-repair` i navodi u polju `actions` ispisa `--output json`.

## Klase popravaka

| Klasa | Ponašanje |
|---|---|
| `auto-safe` | Izvršava se prema zadanim postavkama |
| `auto-with-backup` | Izvršava se samo uz `--with-backup`, nakon uspješne snimke stanja; neuspjela snimka otkazuje popravak |
| `operator-only` | Nikad se ne izvršava. Naredba ispisuje što treba ručno pokrenuti |

Sve što briše imenovane podatke ili troši novac spada u `operator-only`.

| Nalaz | Popravak |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, zatim čišćenje zaustavljenih spremnika, nepovezanih volumena i nekorištenih slika |
| `container.unhealthy`, `container.restart-loop` | Ponovno pokretanje spremnika |
| Neka usluga Rediacc još izvodi zamijenjenu verziju (kod završava na `.binary.replaced`) | Ponovno pokretanje usluga pogođenih repozitorija (samo u razdoblju održavanja) |
| `cert.expiry.near` | Ponovno pokretanje proxyja kako bi ponovno pokušao obnoviti certifikat |
| `acme.challenge.cname-shared` | Dodavanje ACME sidrenog zapisa (opisano u nastavku) |
| `repo.health.warning`, `repo.health.error` | Pokretanje funkcije `repair()` repozitorija |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Ispisuje se naredba koju treba pokrenuti |

Nalazi bez popravka, poput SMART kvarova, temperature, memorije i neuspjele provjere sigurnosne kopije, samo se prijavljuju. Čišćenje nikad ne dira matične direktorije korisnika usluge Hub.

## Razdoblje održavanja

Neki se popravci izvršavaju samo unutar razdoblja održavanja stroja, koje se zapisuje kao `HH:MM-HH:MM` u UTC-u (može prelaziti ponoć). Stroj bez tog razdoblja nikad ih ne izvršava sam.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` ručno pokreće popravke koji su vezani uz razdoblje održavanja.

## Popravak repozitorija

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Naredba pokreće funkcije `repair()` koje deklarira Rediaccfile ([Usluge](/hr/docs/services)), s istim klasama. `repair()` bez deklaracije spada u `operator-only` i izvršava se samo nakon upita ili uz `--yes`. Ispravnost se zatim ponovno provjerava, a izlazni kod slijedi konačnu razinu: `0` u redu ili bez provjere, `1` upozorenje, `2` pogreška ili neuspjeli popravak.

## Sudari ACME provjera

Zamjenski (wildcard) DNS zapis koji je CNAME uzrokuje da ga slijedi svaki naziv `_acme-challenge.<host>`, pa se obnove certifikata sudaraju. Popravak pomoću Cloudflare tokena proxyja na svakom nazivu u sudaru dodaje TXT zapis s vrijednošću `rediacc-acme-anchor`, a zatim ponovno pokreće proxy. Postojeći se zapisi nikad ne mijenjaju. Isto se izvodi i tijekom `rdc machine infra push`.

Za namjernu delegaciju, na primjer kad `_acme-challenge.mail.example.com` pokazuje na drugu zonu, navedite naziv certifikata u `ACME_DELEGATED_NAMES` u datoteci `config.env` proxyja. Navedeni se nazivi nikad ne sidre niti prijavljuju. Bez upotrebljivog Cloudflare tokena delegacija ostavlja nalaz kao `operator-only`. Kad provjera ne može razriješiti naziv, prijavljuje `acme.challenge.unknown` kao upozorenje.

## Povezano

- [Nadzor](/hr/docs/monitoring)
- [Usluge](/hr/docs/services)
- [Repozitoriji](/hr/docs/repositories)
