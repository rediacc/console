---
title: "Snimke stanja za sigurnosne kopije"
description: "Kako rade snimke stanja u pohrani blokova, koliko troše kvote i što ne obećavaju."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: hr
sourceHash: "0d7c86a79b40bf93"
---

# Snimke stanja za sigurnosne kopije

Snimka stanja potpuna je, šifrirana kopija repozitorija u određenom trenutku. Podaci koje spremište kopija već ima nikada se ne prenose dvaput. Iz toga slijede svojstva u nastavku.

## Svojstva

- **Samo promjene nešto koštaju.** Prvo pokretanje prenosi sve zapisane podatke. Kasnija pokretanja prenose samo podatke koji su se promijenili i koje spremište još nema.
- **Jednaki podaci pohranjuju se jednom.** Snimke stanja dijele nepromijenjene podatke, a tako i repozitorij i njegovi [forkovi](/hr/docs/tutorial-forking).
- **Obnova se s vremenom ne usporava.** Svaka se snimka stanja obnavlja izravno, bez ponavljanja lanca inkrementa. Prostor u koji se nikada nije pisalo ostaje prazan, pa obnova zauzima samo onoliko diska koliko podaci trebaju.
- **Svaka snimka stanja stoji sama za sebe.** Ne treba čuvati potpunu sigurnosnu kopiju, a oštećeni inkrement ne poništava kasnije.
- **Provjera uspoređuje svaki pohranjeni dio s njegovim kontrolnim zbrojem.** Pogledajte [Provjera i popravak sigurnosnih kopija](/hr/docs/backup-restore-verify).
- **Prekinuto pokretanje nastavlja se.** Podaci koji su već stigli ne šalju se ponovno.

## Naredbe

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opcija | Učinak |
|--------|--------|
| `--dry-run` | Samo plan. I dalje su potrebni licenca i poslužitelj korisničkih računa |
| `--cold` | Zaustavlja spremnike za vrijeme zamrzavanja. Pogledajte [Hladne snimke stanja](/hr/docs/backup-restore-cold). Ne može se kombinirati s `--dry-run` |
| `--reseed` | Ne vjeruje lokalnom sidru i prenosi cijeli inventar. Ponovno troši kvotu |
| `--accept-identity-change` | Uzima sliku kao novu osnovu nakon što se promijeni identitet šifriranja repozitorija ili se repozitorij smanji. Zakazano pokretanje nikada ne koristi tu opciju |
| `--bwlimit <rate>` | Ograničenje brzine prijenosa, zadano neograničeno |
| `--read-bwlimit <rate>` | Ograničenje brzine čitanja slike s diska (zadano `50M`, `0` = neograničeno) |
| `--parallelism <n>` | Broj blokova koji se prenose istodobno (zadano 4) |
| `--hash-parallelism <n>` | Procesi za izračun sažetaka (zadano 1, `0` = jedan po CPU-u, najviše 16) |
| `--cpu-limit <percent>` | Gornja granica CPU-a, 1-100 (zadano 50) |

## Trošak

Kvota broji fizički jedinstvene pohranjene bajtove nakon deduplikacije, pa trideset snimaka stanja repozitorija koji se sporo mijenja stoji gotovo kao jedna. `rdc backup usage` prikazuje pohranjene bajtove u odnosu na kvotu. Kvote po paketima navedene su na [stranici s cijenama](/hr/pricing). Stroj s besplatnom licencom nema hostirane sigurnosne kopije, a naredbe za sigurnosno kopiranje odbijaju ga uz poruku o nadogradnji.

## Što snimka stanja ne obećava

- **Jedan repozitorij odjednom.** Dva međusobno ovisna repozitorija ne snimaju se kao usklađeni par.
- **Nije kontinuirana replikacija.** Zapisi od posljednje snimke stanja mogu se izgubiti.
- **Nije certificirani WORM.** Ćelije se mogu samo stvoriti, ne i prepisati, ovlaštenje stroja ne dopušta brisanje, a brisanje se odvija na strani poslužitelja prema pravilima čuvanja. To sprječava kompromitirani stroj da uništi svoje sigurnosne kopije, ali to nije potvrda o usklađenosti s propisima.

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations)
- [Čuvanje i pohrana](/hr/docs/backup-restore-retention)
