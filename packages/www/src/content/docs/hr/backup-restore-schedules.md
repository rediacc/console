---
title: "Zakazane sigurnosne kopije"
description: "Definirajte imenovane strategije sigurnosnog kopiranja, vežite ih na strojeve, postavite ih kao rasporede na stroju te pokrećite, pregledavajte ili otkazujte kopiranja."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: hr
sourceHash: "936f111711ac67ed"
---

# Zakazane sigurnosne kopije

Strategija je imenovani raspored s načinom kopiranja, neobaveznim ograničenjem propusnosti, filtrima repozitorija i pravilima čuvanja. Strategije se vežu na strojeve, a postavljanje pretvara vezane strategije u mjerače vremena na stroju.

Uobičajena je postava satna vruća strategija za svaki izvorni repozitorij i tjedna hladna za repozitorije kojima trebaju [snimke stanja konzistentne za aplikaciju](/hr/docs/backup-restore-cold). Zajedničke ćelije pohranjuju se jednom.

## Definiranje strategije

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Opcija | Učinak |
|--------|--------|
| `--destination <name>` | Oznaka odredišta. Dodajte `--target <storeId>` za odabir spremišta, pogledajte [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations) |
| `--cron <expression>` | Raspored, primjerice `"0 2 * * *"` |
| `--mode <hot\|cold>` | Način kopiranja |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Ograničenja za prijenos, čitanje s diska i CPU. `none` poništava zadnja dva |
| `--include <repos>`, `--exclude <repos>` | Filtri odvojeni zarezima. Postavljanje jednoga briše drugi, a `none` briše filtar |
| `--include-forks`, `--no-include-forks` | Sigurnosno kopira i forkove svakog repozitorija koji strategija obuhvaća. Zadano je isključeno |
| `--retention <spec>` | Primjerice `last=7,daily=7,weekly=4,monthly=6`. `none` ga uklanja. Na koje se aplikacije primjenjuje, pogledajte u [Određivanje pravila](/hr/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Pogledajte [Sigurnosne kopije kritične razine](/hr/docs/backup-restore-critical) |
| `--enable`, `--disable` | Uključivanje ili isključivanje strategije |

Nepoznati nazivi odbijaju se pri spremanju strategije.

Popis i pojedinosti strategija prikazuju naredbe `rdc backup strategy list` i `rdc backup strategy show <name>`. Strategiju uklanja naredba `rdc backup strategy remove <name>`. Dodajte `--unbind` da je uklonite sa svih strojeva ili `--destination <name>` da uklonite samo jedno odredište.

## Izvornici i forkovi

Strategija sigurnosno kopira izvornike. Fork je kopija za rad, pa je njegova sigurnosna kopija neobavezna. Bez `--include` strategija obuhvaća sve u spremištu podataka osim forkova upisanih u konfiguraciji. Repozitorij koji konfiguracija ne poznaje ostaje obuhvaćen.

| Za sigurnosno kopiranje | Upotrijebite |
|------------|-----|
| Jednog izvornika | `--include orders` |
| Jednog forka | `--include orders:test` |
| Izvornika i njegovih forkova | `--include 'orders:*'` |
| Svih forkova | `--include-forks` |

`--include` ograničava strategiju na nazive koje navodi. Da biste jedan fork dodali strategiji koja obuhvaća sve, forku zadajte cilj s `--repo-rpo orders:test=24h` ili za njega izradite drugu strategiju. `--exclude orders` izostavlja izvornik, a `--exclude 'orders:*'` i njegove forkove.

Stvaranje, brisanje ili promicanje forka pomoću rdc na računalu ažurira postavljeni raspored. Raspored ostaje kakav jest nakon naredbe izvršene putem hostirane usluge, dok je kopiranje u tijeku i kad mjerači vremena ne navode nijedan poslužitelj korisničkih računa. rdc to tada javlja, a `rdc backup schedule -m server-1` ažurira raspored. Nakon promicanja izvornik zadržava svoje sigurnosne kopije, sada s podacima promaknutog forka.

Kad se u konfiguraciji izbriše izvornik ili preimenuje fork, fork može postati izvornik koji mjerači vremena i dalje izostavljaju. `rdc backup status` navodi takvu aplikaciju i završava s kodom 1.

Raspored postavljen pomoću rdc 4.0.1 sigurnosno kopira i forkove. Nakon ažuriranja jednom pokrenite `rdc backup schedule -m server-1` s konfiguracijom iz koje je postavljen. Pokretanje najprije ispisuje izvornike koji ostaju i forkove koji se izostavljaju, a `--dry-run` ispisuje isto bez izmjene. Forkovi koji su se dotad kopirali navode se u upozorenju, sa svojim id-ovima, jer druga konfiguracija neki od njih može voditi kao izvornik. Već pohranjene snimke stanja ne brišu se.

Prije upotrebe `--include-forks` ažurirajte rdc na svakom računalu koje dijeli konfiguraciju: rdc 4.0.1 pri spremanju konfiguracije odbacuje tu postavku.

## Vezivanje i postavljanje

Strategija koja nije vezana ni na jedan stroj nikad se ne postavlja. Vezivanje mijenja samo lokalnu konfiguraciju, pa stroj ostaje netaknut do postavljanja.

1. Vežite: `rdc backup strategy bind hourly-hot --machine server-1`. Poništava se naredbom `unbind`.
2. Pregledajte: `rdc backup schedule -m server-1 --dry-run`. Ispisuje svaku strategiju kao `created`, `updated`, `unchanged` ili `removed`.
3. Postavite: `rdc backup schedule -m server-1`. Ponovite nakon svake promjene strategije ili vezivanja. Nakon što se posljednja strategija isključi ili joj se ukloni vezivanje, naredba uklanja mjerače vremena sa stroja. Dotad oni i dalje rade. Najprije traži potvrdu jer se time zaustavlja svako zakazano sigurnosno kopiranje na tom stroju, a mjerači vremena iz druge konfiguracije mogu izgledati isto. Skripta to potvrđuje s `--adopt-origin`.

Postavljanje mijenja samo rasporede čiji se sadržaj promijenio, pa ponavljanje ne čini ništa. Ako je u tijeku kopiranje po strategiji koja se treba promijeniti, postavljanje staje uz uputu da ga otkažete ili dodate `--force`, čime se promjena primjenjuje pri sljedećem okidanju, a kopiranje u tijeku ne prekida se. `--reset-failed` nakon uspješnog postavljanja briše zapis stroja o ranijim neuspjelim pokretanjima. Zadano je isključeno, kako bi raniji neuspjesi ostali vidljivi sustavu upozorenja.

Postavljanje uspoređuje nove vremenske okidače (timere) s onima na stroju. Navodi svaki izvornik koji bi se sigurnosno kopirao rjeđe, s najduljim razmakom ili brojem sigurnosnih kopija tjedno, prije i poslije. Više sigurnosnih kopija unutar jednog sata računa se kao jedna. Osoba dobiva obavijest i postavljanje se nastavlja, a AI agent se odbija. Vrijeme postavljeno na samom stroju pomoću `systemctl edit` ostaje na snazi i ne uspoređuje se.


## Pokretanje, pregled i otkazivanje

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` odmah pokreće kopiranje, čak i ako mjerači vremena nisu postavljeni. `status` prikazuje mjerače vremena, nedavne rezultate i po jedan redak za svako odredište te imenuje svaki repozitorij čije se vlastito sigurnosno kopiranje zaustavilo. Fork koji nije obuhvaćen nijednim rasporedom navodi se kao neobavezan i ne smatra se nalazom. Izostavite naziv strategije da biste djelovali na sve.

## Velike repozitorije izuzmite iz čestih strategija

Velik repozitorij koji se može u cijelosti ponovno stvoriti ili onaj čije bi kopiranje trajalo dulje od intervala pripada tjednoj strategiji putem `--include`, jer se pri prekoračenju preskaču sva okidanja mjerača vremena u tom razdoblju ([Hladne snimke stanja](/hr/docs/backup-restore-cold)). Često je dovoljno sigurnosno kopirati samo izvorne sirove podatke.

## Prostor u poolu i prekidi

Svako pokretanje radi na trenutačnoj snimci stanja spremišta podataka, pa su podaci konzistentni dok repozitoriji nastavljaju zapisivati. Dok pokretanje traje, ta snimka zadržava zajedničke blokove, pa brisanja i [čišćenja naredbom trim](/hr/docs/repositories-storage#reclaim-space-with-trim) oslobađaju manje prostora. [Izvješće o ispravnosti pohrane](/hr/docs/monitoring#storage-health) pokazuje koliko je zadržano. Zaustavljanje ili ponovno pokretanje stroja prekida prijenos, a sljedeće pokretanje nastavlja od već pohranjenih ćelija.

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations)
- [Čuvanje sigurnosnih kopija i pohrana](/hr/docs/backup-restore-retention)
