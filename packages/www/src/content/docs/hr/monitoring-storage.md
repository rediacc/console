---
title: "Nadzor: ispravnost pohrane i scrub"
description: "U izvješću o ispravnosti pohrane pročitajte kvotu, dijeljeni prostor i prostor koji se može osloboditi te provjerite tjedni scrub cjelovitosti spremišta podataka."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: hr
sourceHash: "11b9b44331887555"
---

# Nadzor: ispravnost pohrane i scrub

Repozitorij zauzima disk samo za podatke koje sadrži, a forkovi dijele nepromijenjene podatke sa svojim izvornikom. Izvješće o ispravnosti pohrane pokazuje koliko svaki repozitorij stvarno troši iz skupa prostora, a tjedni scrub otkriva neprimijećeno oštećenje podataka.

## Izvješće o ispravnosti pohrane

```bash
rdc machine status server-1 --storage-health
```

| Stupac | Značenje |
|---|---|
| Quota | Najveća veličina do koje repozitorij može narasti |
| Allocated | Koliko repozitorij trenutačno zauzima u skupu prostora |
| Unique | Podaci koje posjeduje samo ovaj repozitorij |
| Shared | Podaci dijeljeni s forkovima i drugim povezanim repozitorijima |
| Reclaimable | Dodijeljeni prostor koji se više ne koristi; vraća ga [`rdc repo trim`](/hr/docs/repositories-storage#reclaim-space-with-trim). `-` kada je demontiran |
| Discards | Vraća li se prostor oslobođen unutar repozitorija u skup |
| Divergence | Udio repozitorija koji je jedinstven samo za njega |
| Frag | Ocjena fragmentacije; informativna |

Kvota i dodijeljeni prostor namjerno se razlikuju. Repozitorij s kvotom od 20 GB koji pohranjuje 6 GB troši iz skupa oko 6 GB, pa zbroj kvota može premašiti veličinu skupa.

Ispod tablice sažetak skupa prikazuje popunjenost i koliko prostora zadržavaju snimke stanja za sigurnosne kopije. Dok sigurnosno kopiranje traje, njegova snimka stanja i dalje upućuje na dijeljene podatke, pa brisanje i trim oslobađaju manje prostora dok ciklus ne završi. Zastarjele snimke stanja iz prekinutih kopiranja uklanjaju se automatski ili pomoću `rdc machine prune`. Drugi sažetak daje virtualnu veličinu, jedinstvene podatke, dijeljene podatke i učinkovitost. Učinkovitost blizu 100 % normalna je za mnogo forkova jednog izvornika.

Pregled traje od 5 do 15 sekundi.

### O fragmentaciji

Stupac Frag pokazuje visoke vrijednosti pod opterećenjem baza podataka i spremnika i ne predviđa brzinu čitanja na SSD-ovima. Naredba za defragmentaciju namjerno ne postoji: defragmentiranjem bi forkovi i snimke stanja prestali dijeliti podatke, a zauzeće skupa moglo bi porasti.

## Tjedni scrub

Svaki stroj jednom tjedno provjerava cjelovitost svog spremišta podataka (scrub), nedjeljom u 02:00 po vremenu stroja, uz nasumičnu odgodu do sat vremena i s najnižim U/I prioritetom (idle). Računajte s oko 8 minuta na 100 GB na SSD-u. Raspored se postavlja automatski pri instalaciji ili ažuriranju Rediacc agenta.

Posljednji rezultat prikazan je kao `scrub_status` u ispisu naredbe `rdc machine status server-1 --system --output json`.

| Stanje | Značenje |
|---|---|
| `ok` | Posljednji scrub nije pronašao pogreške |
| `never_run` | Scrub je zakazan, ali još nije pokrenut |
| `overdue` | Posljednji scrub bio je prije više od 14 dana |
| `errors_found` | Neslaganja kontrolnih zbrojeva; pogledajte `total_errors` i `uncorrectable` |
| `failed` | Scrub je završio pogreškom |

Blokovi označeni kao `uncorrectable` ne mogu se popraviti, jer spremište podataka na jednom disku nema drugu kopiju. Obnovite zahvaćeni repozitorij iz najnovije sigurnosne kopije ([Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)).

### Pokretanje scruba odmah

Nakon nestanka struje ili migracije diska:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Naredba završava kada scrub završi i ne ispisuje rezultat. Rezultat pročitajte u `scrub_status`.

## Povezano

- [Nadzor](/hr/docs/monitoring)
- [Repozitoriji](/hr/docs/repositories)
- [Ograničenja i kvote](/hr/docs/limits)
