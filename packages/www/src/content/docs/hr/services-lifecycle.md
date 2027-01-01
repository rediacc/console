---
title: "Životni ciklus datoteke Rediaccfile"
description: "Provjere ispravnosti, klase popravka, vremenska ograničenja i redoslijed zaustavljanja za funkcije datoteke Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: hr
sourceHash: "34c86df1d8a0ed66"
---

# Životni ciklus datoteke Rediaccfile

Osim funkcija `up()` i `down()`, datoteka Rediaccfile može prijavljivati ispravnost repozitorija i popravljati ga. Svaka funkcija ima vremensko ograničenje, a `down()` uvijek dobiva priliku završiti prije nego što se spremnici zaustave. Osnove su opisane na stranici [Usluge](/hr/docs/services).

## Ispravnost

`health()` izlaznim kodom prijavljuje stanje samog repozitorija: `0` u redu, `1` upozorenje, `2` pogreška, `75` još se zagrijava (upozorenje). Izvršava se uz `rdc repo health`, `rdc machine health` i pri provjeri ispravnosti tijekom postavljanja.

- Izvršava se `health()` svake datoteke Rediaccfile, a računa se najlošija razina.
- Repozitorij u kojem nijedna datoteka Rediaccfile ne definira `health()` prijavljuje da provjere nema, nikad da je ispravan.
- Istek vremena je pogreška za `rdc repo health` i `rdc machine health`. Provjera ispravnosti pri postavljanju tumači ga kao zagrijavanje i pokušava ponovno.

## Popravak

`repair()` se izvršava uz `rdc repo repair`, a uz `rdc machine repair` za repozitorij čiji `health()` nije u redu. Izvršava se samo kad `health()` iz iste datoteke nije u redu, a `health()` se nakon toga ponovno pokreće. `repair()` koji ne uspije ili mu istekne vrijeme je pogreška. Repozitorij koji se još zagrijava treba ostaviti na miru.

`repair()` dobiva `REDIACC_HEALTH_LEVEL` (`warning` ili `error`) i `REDIACC_HEALTH_OUTPUT` (kraj ispisa funkcije `health()`). Redak s komentarom deklarira koliko je funkcija sigurna:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klasa | Tko je pokreće |
|---|---|
| `auto-safe` | `rdc machine repair` i `rdc repo repair` pokreću je sami |
| `auto-with-backup` | Izvršava se samo uz `--with-backup`, nakon uspješne snimke stanja |
| `operator-only` | Nikad sama. `rdc repo repair` najprije pita ili prihvaća `--yes`, a `rdc machine repair` je nikad ne pokreće |

`repair()` bez deklaracije je `operator-only`. `window=only` ograničava izvršavanje na razdoblje održavanja stroja (pogledajte [Nadzor](/hr/docs/monitoring#repair)), osim ako je zadano `--window-override`. Kad više redaka deklarira klasu, vrijedi najstroža.

## Vremenska ograničenja

`up()` i `down()` imaju po 10 minuta. Datoteka Rediaccfile može povećati ograničenje retkom s komentarom:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Ključ | Zadano | Najviše |
|---|---|---|
| `up` | 10 minuta | 60 minuta |
| `down` | 10 minuta | 15 minuta |
| `backup` | 30 sekundi | 300 sekundi |
| `health` | 30 sekundi | 300 sekundi |
| `repair` | 5 minuta | 30 minuta |

Direktiva može ograničenje samo povećati i nikad iznad najveće vrijednosti, pa repozitorij ne može toliko skratiti `down()` da bude prekinut. Nepoznati ključevi zanemaruju se uz upozorenje. Kad vrijeme istekne, od funkcije se traži da stane, a 10 sekundi kasnije se prekida.

## Redoslijed zaustavljanja

Spremnici repozitorija ne zaustavljaju se dok njegov `down()` ne završi. To vrijedi za `rdc repo down --unmount`, `machine converge`, ponovno pokretanje Docker usluge repozitorija i gašenje domaćina, a `down()` se izvršava jednom po zaustavljanju.

- Kad funkciji `down()` istekne vrijeme u postupku koji je najprije mora izvršiti, poput `repo down --unmount`, spremnici ostaju pokrenuti. `--force` ipak nastavlja.
- Kad funkciji `down()` istekne vrijeme tijekom gašenja domaćina ili ponovnog pokretanja usluge, ona se prekida i zaustavljanje se nastavlja.
- Pad Docker daemona ili domaćina, kao i nestanak struje, preskače `down()`.

## Povezano

- [Usluge](/hr/docs/services)
- [Automatsko pokretanje i oporavak](/hr/docs/autostart-recovery)
- [Nadzor](/hr/docs/monitoring)
