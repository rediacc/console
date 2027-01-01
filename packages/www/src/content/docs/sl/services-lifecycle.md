---
title: "Življenjski cikel Rediaccfile"
description: "Preverjanja stanja, razredi popravil, časovne omejitve in vrstni red zaustavitve za funkcije Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: sl
sourceHash: "34c86df1d8a0ed66"
---

# Življenjski cikel Rediaccfile

Poleg `up()` in `down()` lahko Rediaccfile poroča o stanju repozitorija in ga popravi. Vsaka funkcija ima časovno omejitev in `down()` vedno dobi priložnost, da konča, preden se vsebniki ustavijo. Osnove so na strani [Storitve](/sl/docs/services).

## Preverjanje stanja

`health()` z izhodno kodo poroča o stanju repozitorija: `0` v redu, `1` opozorilo, `2` napaka, `75` se še ogreva (opozorilo). Teče ob `rdc repo health`, `rdc machine health` in pri preverjanju stanja ob uvedbi.

- Zažene se `health()` vsake datoteke Rediaccfile in šteje najslabša raven.
- Repozitorij, pri katerem nobena datoteka Rediaccfile ne določa `health()`, poroča, da preverjanja ni, nikoli pa, da je zdrav.
- Potek časa je napaka za `rdc repo health` in `rdc machine health`. Preverjanje stanja ob uvedbi ga razume kot ogrevanje in poskusi znova.

## Popravilo

`repair()` teče ob `rdc repo repair` in ob `rdc machine repair` za repozitorij, katerega `health()` ni v redu. V posamezni datoteki teče samo, kadar njen `health()` ni v redu, nato se `health()` zažene znova. Spodletel `repair()` ali `repair()` s prekoračenim časom je napaka. Repozitorij, ki se še ogreva, pustite pri miru.

`repair()` prejme `REDIACC_HEALTH_LEVEL` (`warning` ali `error`) in `REDIACC_HEALTH_OUTPUT` (konec izpisa `health()`). Vrstica s komentarjem določa, kako varna je funkcija:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Razred | Kdo ga zažene |
|---|---|
| `auto-safe` | `rdc machine repair` in `rdc repo repair` ga zaženeta sama |
| `auto-with-backup` | Teče samo z `--with-backup`, po uspešnem posnetku stanja |
| `operator-only` | Nikoli sam od sebe. `rdc repo repair` najprej vpraša ali sprejme `--yes`, `rdc machine repair` ga nikoli ne zažene |

`repair()` brez navedbe je `operator-only`. `window=only` omeji zagon na vzdrževalno okno stroja (glejte [Spremljanje](/sl/docs/monitoring#repair)), razen če je podan `--window-override`. Kadar razred navaja več vrstic, šteje najstrožji.

## Časovne omejitve

`up()` in `down()` imata vsak po 10 minut. Rediaccfile lahko omejitev podaljša z vrstico s komentarjem:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Ključ | Privzeto | Zgornja meja |
|---|---|---|
| `up` | 10 minut | 60 minut |
| `down` | 10 minut | 15 minut |
| `backup` | 30 sekund | 300 sekund |
| `health` | 30 sekund | 300 sekund |
| `repair` | 5 minut | 30 minut |

Direktiva omejitev lahko samo podaljša, največ do zgornje meje, zato repozitorij ne more skrajšati časa za `down()` in ga s tem prisilno končati. Neznani ključi se prezrejo z opozorilom. Ob poteku časa funkcija dobi zahtevo, naj se ustavi, 10 sekund pozneje pa se prisilno konča.

## Vrstni red zaustavitve

Vsebniki repozitorija se ne ustavijo, dokler se njegov `down()` ne konča. To velja za `rdc repo down --unmount`, `machine converge`, ponovni zagon storitve Docker repozitorija in zaustavitev gostitelja, `down()` pa se ob vsaki zaustavitvi izvede enkrat.

- Kadar `down()` prekorači čas pri ukazu, ki mora najprej počakati nanj, na primer `repo down --unmount`, vsebniki tečejo naprej. `--force` kljub temu nadaljuje.
- Kadar `down()` prekorači čas med zaustavitvijo gostitelja ali ponovnim zagonom storitve, se prisilno konča in zaustavitev se nadaljuje.
- Sesutje demona Docker ali gostitelja ali izpad napajanja `down()` preskoči.

## Povezane strani

- [Storitve](/sl/docs/services)
- [Samodejni zagon in obnovitev](/sl/docs/autostart-recovery)
- [Spremljanje](/sl/docs/monitoring)
