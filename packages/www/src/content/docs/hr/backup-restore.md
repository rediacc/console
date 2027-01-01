---
title: "Sigurnosno kopiranje i obnova"
description: "Snimajte šifrirane repozitorije u pohranu blokova, gdje se prenose samo promijenjene ćelije i svaka se snimka stanja obnavlja izravno, ili čuvajte kopiju na drugom stroju."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: hr
sourceHash: "0d2da61a5cca09fd"
---

# Sigurnosno kopiranje i obnova

Rediacc sigurnosno kopira šifrirane repozitorije i obnavlja ih na istom ili drugom stroju. Sa stroja odlazi samo šifrirani sadržaj, a za obnovu je potreban ključ diska repozitorija iz konfiguracije.

Postoje dva neovisna načina. Repozitorij sigurnosno kopiran na jedan način nije sigurnosno kopiran i na drugi.

| Način | Naredba | Namjena |
|------|---------|-----|
| Snimke stanja u pohranu blokova | `rdc backup snapshot` | Povijest kroz koju se možete vraćati. Glavni način |
| Kopija na drugom stroju | `rdc repo push`, `rdc repo pull` | Trenutačno stanje na hardveru pod vašom izravnom kontrolom. Bez računa u oblaku |

## Napravite snimku stanja

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Prvo pokretanje prenosi svaku zapisanu ćeliju. Kasnija pokretanja prenose samo ćelije koje spremište još nema, a svaka se snimka stanja obnavlja izravno, bez lanca inkrementalnih kopija. Za snimke stanja potrebni su poslužitelj korisničkih računa dostupan stroju i licencirani repozitorij; bez njih se naredba odbija, uključujući `--dry-run`. Pogledajte [Snimke stanja](/hr/docs/backup-restore-snapshots).

## Obnova

`rdc backup restore` pretvara sigurnosnu kopiju u aktivan repozitorij. Ista se naredba koristi za pohranu blokova i za kopiju koju je push ostavio na stroju.

**Prvo pravilo oporavka:** Nikada ne radite na jedinoj kopiji kupca. Najprije napravite kopiju i obnavljajte na novo mjesto.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Ispišite cijele ID-ove snimaka stanja naredbom `rdc backup manifests my-app -o json`; tablica prikazuje skraćeni oblik. Popis sadrži i snimke stanja forkova tog repozitorija te njegove snimke sa strojeva na kojima je bio prije, svaku s njezinim repozitorijem i strojem.
2. Odaberite trenutak zastavicom `--at`, koja prima ID snimke stanja ili vrijeme prema RFC 3339. Za zadano vrijeme uzima se najnovija snimka stanja ovog repozitorija nastala na ovom stroju u tom trenutku ili prije njega, a vrijeme prije kojeg nema snimke odbija se. Prije nego što išta pročita, obnova navodi iz kojeg je repozitorija, stroja i vremena snimka stanja. Ako snimka pripada drugom repozitoriju, primjerice forku, najprije traži potvrdu, a bez terminala se zaustavlja.
3. Rezultatu dajte naziv zastavicom `--as`. Obnova pod novim nazivom ne prepisuje ništa, a naziv koji već postoji odbija se.
4. Dodajte `--up` da biste nakon prijenosa postavili repozitorij.

Prije nego što išta postavi, obnova ključem diska iz konfiguracije isprobava može li se sastavljena slika otvoriti. Ako to ne uspije, ništa se ne postavlja, a preuzeti sadržaj ostaje spreman za ponovni pokušaj. `--allow-unopenable` postavlja sliku nastalu prije promjene ključa diska.

Tajne pohranjene u sustavu Rediacc ne vraćaju se obnovom: izostavite `--up`, ponovno ih postavite naredbom `rdc repo secret set <repo> --key <KEY> --value - --current ""`, a zatim pokrenite repozitorij naredbom `rdc repo up <repo>`. Pogledajte [Tajne repozitorija](/hr/docs/repositories-secrets).

| Zastavica | Učinak |
|------|--------|
| `--from <storeId>` | Čita jedno imenovano spremište, bez zamjenskog. Pogledajte [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations) |
| `--any-stream` | Uz `--at` ispisuje i sigurnosne kopije forkova i drugih strojeva te pita koju upotrijebiti. Bez terminala naredba ispisuje popis i zaustavlja se, a uz ID snimke stanja zastavica potvrđuje da se misli na drugi repozitorij |
| `--path <file-or-dir>` | Obnavlja samo tu putanju, uz `--at` |
| `--to <dir>` | Uz `--path` određuje kamo je postaviti |
| `--no-seed` | Dohvaća svaki blok iz spremišta, što dokazuje da je spremište čitljivo |
| `--salvage` | Nastavlja preko izgubljenih blokova, uz `--as`. Pogledajte [Provjera i popravak sigurnosnih kopija](/hr/docs/backup-restore-verify) |

[Pohrana konfiguracija](/hr/docs/config-storage) vraća ključ diska na novom stroju.

Sigurnosna kopija otvara se samo ključem diska svog repozitorija, a korisnički ga račun nikada nema u čitljivom obliku. Ključ diska je u konfiguraciji radne stanice koja je stvorila repozitorij.

- **S pohranom konfiguracija.** Pokrenite `rdc auth login`, zatim `rdc vault enable`, dodajte novi stroj i obnovite. Pohranu otvara ključ za otključavanje ili kod za oporavak.
- **Bez nje.** Kopirajte konfiguracijsku datoteku stare radne stanice, ili sigurnosnu kopiju te datoteke, u konfiguracijski direktorij i navedite je s `--config <name>`. Kada ne preostane nijedna kopija te datoteke, nitko ne može otvoriti sigurnosne kopije. `rdc vault enable` to sprječava, ako je pokrenuta prije gubitka.

## Čuvanje

Poslužitelj briše snimke stanja prema pravilima čuvanja po lozi repozitorija. Pravila zadajte naredbom `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Pravila, pregledi i odgođeno brisanje opisani su na stranici [Čuvanje i pohrana](/hr/docs/backup-restore-retention).

## Hostirana pohrana sigurnosnih kopija

Stranica Pohrana na portalu, na adresi `/account/backup-storage`, prikazuje potrošnju hostiranih sigurnosnih kopija u odnosu na kvotu paketa i repozitorije koji je koriste. Stroj s besplatnom licencom nema hostirane sigurnosne kopije. Kada se kvota premaši, postojeće se kopije čuvaju, a novi prijenosi blokiraju se dok potrošnja ne padne ili dok ne prijeđete na veći paket.

## U ovom odjeljku

- [Snimke stanja](/hr/docs/backup-restore-snapshots): kako rade, trošak i ograničenja.
- [Hladne snimke stanja](/hr/docs/backup-restore-cold): kopije dosljedne na razini aplikacije.
- [Kopije između strojeva](/hr/docs/backup-restore-machine-copy): push, pull i migracija.
- [Čuvanje i pohrana](/hr/docs/backup-restore-retention): pravila, odgođeno brisanje, potrošnja.
- [Provjera i popravak sigurnosnih kopija](/hr/docs/backup-restore-verify): razine provjere, provjera ključa diska, spašavanje.
- [Sigurnosne kopije kritične razine](/hr/docs/backup-restore-critical): ciljevi, kuke, veličina ćelije.
- [Zakazane sigurnosne kopije](/hr/docs/backup-restore-schedules): strategije i mjerači vremena.

## Povezano

- [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations)
- [Preuzimanje sigurnosne kopije](/hr/docs/backup-download)
- [Čišćenje](/hr/docs/pruning)
