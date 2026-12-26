---
title: "Spremljanje: popravila"
description: "Uporabite varne popravke za ugotovitve o stanju strojev in repozitorijev, nastavite vzdrževalno okno in odpravite kolizije izzivov ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: sl
sourceHash: "c839e2225723c3cc"
---

# Spremljanje: popravila

`rdc machine health` samo poroča. `rdc machine repair` ukrepa pri ugotovitvah, za katere obstaja varen popravek, nato stroj znova preveri. Vsak popravek najprej potrdi, da ugotovitev še obstaja, zato drugi zagon sporoči, da ni treba narediti ničesar.

## Zaženite popravilo

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Z `--dry-run` izpišite, kaj bi se izvedlo.
2. Brez te možnosti uporabite privzeto dovoljene popravke.
3. Preberite ponovno preverjanje na koncu. Izhodna koda je `0`, ko ni ostalo nič, `1`, ko ostanejo opozorila ali postavke samo za operaterja, in `2`, ko ostane napaka ali kritična ugotovitev ali popravek ni uspel. Popravilo nikoli ne vrne kode `3`.

Vsako dejanje se zapiše v dnevnik stroja z oznako `rediacc-repair` in navede v polju `actions` v izpisu `--output json`.

## Razredi popravkov

| Razred | Obnašanje |
|---|---|
| `auto-safe` | Izvede se privzeto |
| `auto-with-backup` | Izvede se samo z `--with-backup` po uspešnem posnetku stanja; neuspel posnetek prekliče popravek |
| `operator-only` | Nikoli se ne izvede. Ukaz izpiše, kaj zagnati ročno |

Vse, kar briše poimenovane podatke ali porablja denar, je `operator-only`.

| Ugotovitev | Popravek |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, nato čiščenje ustavljenih vsebnikov, osirotelih nosilcev in neuporabljenih slik |
| `container.unhealthy`, `container.restart-loop` | Ponovni zagon vsebnika |
| Storitev Rediacc še vedno poganja zamenjano različico (koda se konča z `.binary.replaced`) | Ponovni zagon prizadetih storitev repozitorija (samo v vzdrževalnem oknu) |
| `cert.expiry.near` | Ponovni zagon posredniškega strežnika, da znova poskusi podaljšanje |
| `acme.challenge.cname-shared` | Dodajanje sidrnega zapisa ACME (spodaj) |
| `repo.health.warning`, `repo.health.error` | Zagon funkcije `repair()` repozitorija |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Izpiše se ukaz, ki ga zaženete sami |

O ugotovitvah brez popravka, kot so napake SMART, temperatura, pomnilnik in neuspelo preverjanje varnostne kopije, ukaz samo poroča. Čiščenje se nikoli ne dotakne domačih map uporabnikov storitve Hub.

## Vzdrževalno okno

Nekateri popravki se izvedejo samo v vzdrževalnem oknu stroja, zapisanem kot `HH:MM-HH:MM` v UTC (lahko sega čez polnoč). Stroj brez okna jih nikoli ne izvede sam.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` ročno zažene popravke, ki se sicer izvajajo samo v oknu.

## Popravilo repozitorija

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Ukaz zažene funkcije `repair()`, ki jih deklarira datoteka Rediaccfile ([Storitve](/sl/docs/services)), z enakimi razredi. Funkcija `repair()` brez deklaracije je `operator-only` in se zažene samo po potrditvi ali z `--yes`. Stanje se nato znova preveri, izhodna koda pa sledi končni ravni: `0` v redu ali brez preverjanja, `1` opozorilo, `2` napaka ali neuspelo popravilo.

## Kolizije izzivov ACME

Nadomestni zapis DNS, ki je CNAME, povzroči, da mu sledi vsako ime `_acme-challenge.<host>`, zato pride pri podaljševanju potrdil do kolizij. Popravek vsakemu prizadetemu imenu z žetonom Cloudflare posredniškega strežnika doda zapis TXT z vrednostjo `rediacc-acme-anchor`, nato posredniški strežnik znova zažene. Obstoječi zapisi se nikoli ne spremenijo. Popravek se izvede tudi med `rdc machine infra push`.

Za namerno delegacijo, na primer `_acme-challenge.mail.example.com`, ki kaže v drugo cono, ime potrdila navedite v `ACME_DELEGATED_NAMES` v datoteki `config.env` posredniškega strežnika. Za navedena imena se nikoli ne doda sidrni zapis in se o njih ne poroča. Brez uporabnega žetona Cloudflare delegacija pusti ugotovitev v razredu `operator-only`. Ko preverjanje ne more razrešiti imena, sporoči `acme.challenge.unknown` kot opozorilo.

## Povezane strani

- [Spremljanje](/sl/docs/monitoring)
- [Storitve](/sl/docs/services)
- [Repozitoriji](/sl/docs/repositories)
