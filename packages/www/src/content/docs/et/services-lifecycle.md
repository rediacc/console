---
title: "Rediaccfile'i elutsükkel"
description: "Tervisekontrollid, parandusklassid, ajalõpud ja seiskamisjärjekord Rediaccfile'i funktsioonidele."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: et
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Rediaccfile'i elutsükkel

Lisaks funktsioonidele `up()` ja `down()` saab Rediaccfile hoidla tervisest teatada ja seda parandada. Igal funktsioonil on ajapiir ning `down()` saab alati võimaluse lõpule jõuda enne konteinerite peatamist. Põhitõed on lehel [Teenused](/et/docs/services).

## Tervis

`health()` teatab hoidla enda oleku väljumiskoodiga: `0` korras, `1` hoiatus, `2` viga, `75` alles soojeneb (hoiatus). See käivitub käskudel `rdc repo health`, `rdc machine health` ja juurutamise tervisevärava juures.

- Iga Rediaccfile'i `health()` käivitub ja arvesse läheb halvim tase.
- Hoidla, kus ükski Rediaccfile ei määra `health()`, teatab kontrolli puudumisest, mitte kunagi terviklikkusest.
- Ajalõpp on viga käskudele `rdc repo health` ja `rdc machine health`. Juurutamise tervisevärav loeb selle alles soojenevaks ja proovib uuesti.

## Parandus

`repair()` käivitub käsul `rdc repo repair` ning käsul `rdc machine repair` hoidlale, mille `health()` pole korras. See käivitub ainult siis, kui oma faili `health()` pole korras, ja `health()` käivitub pärast uuesti. Ebaõnnestunud või ajalõppenud `repair()` on viga. Hoidlat, mis alles soojeneb, tuleks rahule jätta.

`repair()` saab `REDIACC_HEALTH_LEVEL` (`warning` või `error`) ja `REDIACC_HEALTH_OUTPUT` (`health()` väljundi saba). Kommentaarirea deklareerib, kui ohutu funktsioon on:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klass | Kes seda käivitab |
|---|---|
| `auto-safe` | `rdc machine repair` ja `rdc repo repair` käivitavad selle ise |
| `auto-with-backup` | Töötab ainult lipuga `--with-backup`, pärast edukat hetktõmmist |
| `operator-only` | Mitte kunagi ise. `rdc repo repair` küsib esmalt või võtab `--yes` ning `rdc machine repair` ei käivita seda kunagi |

Deklaratsioonita `repair()` on `operator-only`. `window=only` piirab käivituse masina hooldusaknaga (vt [Jälgimine](/et/docs/monitoring#repair)), kui pole antud `--window-override`. Kui mitu rida deklareerib klassi, loeb kõige piiravam.

## Ajalõpud

`up()` ja `down()` saavad kumbki 10 minutit. Muuda seda lippudega `--up-timeout` ja `--down-timeout` või masinas muutujatega `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT` ja `RENET_REPAIR_TIMEOUT`. Rediaccfile saab piiri tõsta kommentaarireaga:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Võti | Vaikimisi | Lagi |
|---|---|---|
| `up` | 10 minutit | 60 minutit |
| `down` | 10 minutit | 15 minutit |
| `backup` | 30 sekundit | 300 sekundit |
| `health` | 30 sekundit | 300 sekundit |
| `repair` | 5 minutit | 30 minutit |

Direktiiv ainult tõstab piiri ja piiratakse selle laega, seega ei saa hoidla `down()` lühendada tapmiseks. Tundmatud võtmed ignoreeritakse hoiatusega. Ajalõppu korral palutakse funktsioonil peatuda ja see tapetakse 10 sekundit hiljem.

## Seiskamisjärjekord

Hoidla konteinerid ei peatu enne, kui selle `down()` on lõppenud. See hõlmab `rdc repo down --unmount`, `machine converge`, hoidla Dockeri teenuse taaskäivitust ja hosti seiskamist ning `down()` käivitub peatamise kohta üks kord.

- Kui `down()` aegub teel, mis seda esmalt vajab, näiteks `repo down --unmount`, jäävad konteinerid tööle. `--force` jätkab ikkagi.
- Kui `down()` aegub hosti seiskamise või teenuse taaskäivituse ajal, see tapetakse ja peatamine jätkub.
- Dockeri deemoni või hosti krahh või voolukatkestus jätab `down()` vahele.

## Seotud

- [Teenused](/et/docs/services)
- [Automaatkäivitus ja taastamine](/et/docs/autostart-recovery)
- [Jälgimine](/et/docs/monitoring)
