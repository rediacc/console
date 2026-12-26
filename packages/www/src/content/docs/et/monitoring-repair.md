---
title: "Jälgimine: parandamine"
description: "Rakenda ohutud parandused masina ja hoidla tervise leidudele, sea hooldusaken ja paranda ACME-väljakutse kokkupõrked."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: et
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Jälgimine: parandamine

`rdc machine health` ainult teatab. `rdc machine repair` tegutseb leidudega, millel on ohutu parandus, ja kontrollib seejärel masinat uuesti. Iga parandus kinnitab esmalt, et selle leid on endiselt olemas, nii et teine käivitus teatab, et midagi pole teha.

## Parandamise käivitamine

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Käivita lipuga `--dry-run`, et loetleda, mis käivituks.
2. Käivita ilma selleta, et rakendada vaikimisi lubatud parandused.
3. Loe lõpus olevat uuestikontrolli. Väljumiskood on `0`, kui midagi pole alles, `1`, kui hoiatused või ainult operaatorile mõeldud punktid jäävad, ja `2`, kui viga või kriitiline leid jääb või parandus ebaõnnestus. Parandus ei välju kunagi koodiga `3`.

Iga toiming kirjutatakse masina päevikusse sildi `rediacc-repair` all ja loetletakse `--output json` massiivis `actions`.

## Parandusklassid

| Klass | Käitumine |
|---|---|
| `auto-safe` | Töötab vaikimisi |
| `auto-with-backup` | Töötab ainult lipuga `--with-backup`, pärast edukat hetktõmmist; ebaõnnestunud hetktõmmis tühistab parandus |
| `operator-only` | Ei tööta kunagi. Käsk prindib, mida käsitsi käivitada |

Kõik, mis kustutab nimega andmeid või kulutab raha, on `operator-only`.

| Leid | Parandus |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trimmi, seejärel kärbi peatatud konteinerid, rippuvad köited ja kasutamata tõmmised |
| `container.unhealthy`, `container.restart-loop` | Taaskäivita konteiner |
| Rediacci teenus käitab endiselt asendatud versiooni (kood lõpeb osaga `.binary.replaced`) | Taaskäivita mõjutatud hoidla teenused (ainult hooldusaknas) |
| `cert.expiry.near` | Taaskäivita proksi, et see uuendust uuesti proovida |
| `acme.challenge.cname-shared` | Lisa ACME ankurkirje (allpool) |
| `repo.health.warning`, `repo.health.error` | Käivita hoidla `repair()` |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Prinditakse käsuna käivitamiseks |

Leidudest, millel parandust pole, näiteks SMART-tõrked, temperatuur, mälu ja ebaõnnestunud varukoopia kontroll, ainult teatatakse. Kärpimine ei puuduta kunagi Hubi kasutajate kodusid.

## Hooldusaken

Mõned parandused töötavad ainult masina hooldusaknas, mis kirjutatakse `HH:MM-HH:MM` UTC-s (see võib ületada kesköö). Aknata masin ei käivita neid iseseisvalt kunagi.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` käivitab ainult aknas lubatud parandused käsitsi.

## Hoidla parandamine

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Käsk käivitab funktsioonid `repair()`, mille Rediaccfile deklareerib ([Teenused](/et/docs/services)), samade klassidega. Deklaratsioonita `repair()` on `operator-only` ja töötab ainult pärast küsimust või lipuga `--yes`. Tervist kontrollitakse pärast uuesti ning väljumiskood järgib lõplikku taset: `0` korras või kontrolli pole, `1` hoiatus, `2` viga või ebaõnnestunud parandus.

## ACME-väljakutse kokkupõrked

Metamärgi DNS-kirje, mis on CNAME, paneb iga nime `_acme-challenge.<host>` seda järgima, seega põrkuvad sertifikaadi uuendused kokku. Parandus lisab igale kokkupõrkavale nimele TXT-kirje väärtusega `rediacc-acme-anchor`, kasutades proksi Cloudflare'i tokenit, ja taaskäivitab seejärel proksi. Olemasolevaid kirjeid ei muudeta kunagi. See töötab ka käsu `rdc machine infra push` ajal.

Tahtliku delegeerimise puhul, näiteks `_acme-challenge.mail.example.com` osutab teisele tsoonile, loetle sertifikaadi nimi proksi `config.env` muutujas `ACME_DELEGATED_NAMES`. Loetletud nimesid ei ankurdata ega teatata kunagi. Kasutatava Cloudflare'i tokenita jätab delegeerimine leiu olekusse `operator-only`. Kui kontroll ei suuda nime lahendada, teatab see hoiatusena `acme.challenge.unknown`.

## Seotud

- [Jälgimine](/et/docs/monitoring)
- [Teenused](/et/docs/services)
- [Repositooriumid](/et/docs/repositories)
