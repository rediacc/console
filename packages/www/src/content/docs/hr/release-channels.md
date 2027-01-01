---
title: "Kanali izdanja"
description: "Po čemu se razlikuju Edge i Stable i koji kanal koristiti."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: hr
sourceHash: "ae269d80d87b7991"
---

Rediacc isporučuje ažuriranja CLI-ja kroz dva kanala, **Stable** i **Edge**. Oba se povezuju s istim proizvodom, pa su korisnički račun, njegov paket i ograničenja jednaki na oba. Kanali se razlikuju samo po tome koliko brzo izdanje stiže do instalacije.

## Usporedba kanala

| | Stable | Edge |
|---|---|---|
| **Ritam isporuke** | Nakon 7 dana provjere na kanalu Edge | Svako spajanje u main |
| **Najbolje za** | Produkciju i plaćena radna opterećenja | Rani pristup i isprobavanje |
| **Nedostatak** | Najnovije značajke stižu do 7 dana kasnije | Noviji, slabije testiran kod |
| **Paketi, ograničenja, korisnički račun i podaci** | Jednako | Jednako |

Edge je zadani kanal: koriste ga instalacijske skripte i `rdc update`, osim ako je kanal odabran ili već spremljen u konfiguraciji. Za produkciju i plaćena radna opterećenja odaberite Stable. Kritični hitni popravci mogu se objaviti na kanalu Stable bez čekanja na provjeru.

## Kako izdanje prelazi na Stable

1. Svako spajanje u main odmah se objavljuje na kanalu Edge.
2. Nakon 7 dana na kanalu Edge izdanje prelazi na kanal Stable.
3. Kritični hitni popravak može ići na oba kanala odjednom.

Stable stoga zaostaje za kanalom Edge najviše 7 dana, a provjera otkriva regresije prije nego što stignu do njega.

## Jedan proizvod, dva kanala

Korisnički račun nalazi se u svojoj regiji podataka (`eu.rediacc.cloud`, `us.rediacc.cloud` ili `asia.rediacc.cloud`), bez obzira na to koji se kanal koristi. Promjena kanala nikad ne utječe na korisnički račun, njegove podatke ni pretplatu. Pogledajte [Regije podataka](/hr/docs/data-regions).

## Promjena kanala

CLI koristi kanal odabran pri instalaciji. Naredbe za instalaciju, postavljanje upravitelja paketa i Docker oznake po kanalu nalaze se na stranici [Instalacija](/hr/docs/installation). Za promjenu kanala instaliranog CLI-ja:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Pravila verzija

Glavni (root) administrator instalacije na adresi **/account/admin/version-policy** postavlja najstarije verzije klijenata koje usluga prihvaća, pa se izdanje može povući bez čekanja da se ažurira svaka instalacija. Svaka vrsta klijenta (CLI, desktop i web) ima vlastiti redak.

1. **Add** s nazivom vrste klijenta, pokraj oznake **Add policy for:**, otvara novi redak za vrstu klijenta koja ga nema.
2. **Edit** postavlja **Min Version**, ispod koje usluga odbija klijenta, i **Warn Version**, ispod koje klijent dobiva poruku da se ažurira.
3. **Save**, ili **Add** u novom retku, bilježi promjenu s vremenom i administratorom koji ju je napravio.

## Povezano

- [Instalacija](/hr/docs/installation)
- [Regije podataka](/hr/docs/data-regions)
