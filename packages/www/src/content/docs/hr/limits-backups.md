---
title: Ograničenja i kvota sigurnosnih kopija
description: Ograničenja istodobnosti, čuvanja i kvote pohrane za sigurnosne kopije u sustavu Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: hr
sourceHash: "d244d01bbed443e3"
---

# Ograničenja i kvota sigurnosnih kopija

Sigurnosne kopije ograničene su pravilima istodobnosti, pravilima čuvanja i kvotom pohrane po pretplati.

## Ograničenja

| Ograničenje | Vrijednost |
|---|---|
| Snimke stanja po repozitoriju | Nema ograničenja osim kvote pohrane. Svaka se snimka obnavlja neovisno |
| Istodobne snimke jednog repozitorija | 1. Drugo se pokretanje preskače, ne stavlja se u red. Nakon toga ga pokrenite ponovno |
| Istodobne hladne snimke | 1 po spremištu podataka. Druga naredba `rdc backup snapshot --cold` odmah se odbija i ništa ne zaustavlja |
| Učestalost sigurnosnog kopiranja | Nema najmanjeg razmaka. Brzinu prijenosa ograničite naredbom `rdc backup strategy set <name> --bwlimit "6M"` |
| Sigurnosno kopiranje među strojevima | Podržano. Na odredištu mora biti dovoljno mjesta u spremištu podataka |

## Čuvanje

Pravila čuvanja postavite naredbom `rdc backup retention set` i zastavicama `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` ili `--keep-within`. Pravila se provode na strani poslužitelja. Učinak pravila pregledajte naredbom `rdc backup retention preview`. `rdc backup retention clear` uklanja pravila i ponovno vrijede zadana pravila paketa ili poslužitelja. Svaki paket ima vlastitu gornju granicu za te vrijednosti.

## Kvota pohrane

Snimke stanja odlaze u hostiranu pohranu blokova, a mjere se po pretplati u **fizički jedinstvenim pohranjenim bajtovima**: onome što ostaje nakon deduplikacije. Snimke koje dijele podatke i repozitoriji iz iste obitelji forkova broje te podatke jednom. Kvota po paketu navedena je na [stranici s cijenama](/hr/pricing). Pretplata može imati vlastitu vrijednost, zato provjerite stvarni broj:

```bash
rdc backup usage
```

Registrirani (besplatni) korisnički računi nemaju hostiranu pohranu i kopije spremaju u vlastito S3 spremište.

Kvota se provjerava prije prijenosa podataka. Snimka koja bi je premašila odbija se kad stroj zatraži prijenos. Točno popunjena kvota je dopuštena, a jedan bajt više se odbija. Prijenosi koji su još u tijeku računaju se kao iskorišteni. Prekoračenje kvote nikad ništa ne briše: novi prijenosi se zaustavljaju, a postojeće snimke ostaju.

## Kad pretplata istekne

Pohrana sigurnosnih kopija postaje dostupna samo za čitanje. Postojeće snimke mogu se čitati, a nove se ne prenose. Kada plaćeni paket završi i korisnički račun prijeđe na paket Free, podaci se čuvaju najmanje **30 dana**, a zatim brišu. Kada pretplata istekne bez tog prelaska, podaci se čuvaju **60 dana**. Sama obustava ne briše ništa. Povrat novca za pretplatu pauzira brisanje.

Kopije sa stroja na stroj napravljene naredbom `rdc repo push` ne troše ovu kvotu. Spremaju se u odredišno spremište podataka i ograničene su njegovim slobodnim prostorom.

## Povezano

- [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Ograničenja i kvote](/hr/docs/limits)
