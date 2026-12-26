---
title: Podsjetnik za sigurnosne kopije
description: "Kratki pregled naredbi rdc za sigurnosno kopiranje, obnovu, čuvanje, rasporede i migraciju."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: hr
sourceHash: "5b16280c66b92352"
---

# Podsjetnik za sigurnosne kopije

Naredbe za snimke stanja, obnovu, čuvanje, rasporede i premještanje repozitorija među strojevima. Snimke stanja spremaju se u spremište blokova (chunk store), a za to su potrebni poslužitelj korisničkih računa i licencirani repozitorij. Sve opcije pojedine naredbe prikazuje `--help`. Opće naredbe nalaze se u [podsjetniku za RDC CLI](/hr/docs/rdc-cheat-sheet).

## Snimke stanja i obnova

| Naredba | Opis |
|---------|-------------|
| `rdc backup snapshot <repo>` | Prenosi snimku stanja: prvi put cijeli sadržaj, poslije samo promijenjene podatke |
| `rdc backup snapshot <repo> --dry-run` | Prikazuje što bi se prenijelo |
| `rdc backup manifests <repo> -o json` | Ispisuje spremljene snimke stanja s njihovim repozitorijem i strojem |
| `rdc backup browse <repo>` | Ispisuje datoteke koje repozitorij sadrži |
| `rdc backup verify <repo>` | Provjerava sigurnosnu kopiju u odnosu na spremište blokova |
| `rdc backup usage` | Pohranjeni bajtovi u odnosu na kvotu |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Obnavlja snimku stanja pod novim nazivom i pokreće repozitorij |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Briše jednu snimku stanja; sljedeće čišćenje smeća (garbage collection) oslobađa njezine podatke |

## Čuvanje

| Naredba | Opis |
|---------|-------------|
| `rdc backup retention <repo>` | Prikazuje pravilo koje se provodi za lozu repozitorija |
| `rdc backup retention preview <repo>` | Prikazuje što bi sljedeće čišćenje izbrisalo |
| `rdc backup retention set <repo> --keep-daily 7` | Deklarira pravilo; `--stream <id>` ograničava ga na jedan tok |
| `rdc backup retention clear <repo>` | Uklanja pravilo, pa se čuva svaka snimka stanja |

## Strategije i rasporedi

Strategija povezuje odredište, raspored i način kopiranja. `backup schedule` postavlja vezane strategije na stroj kao mjerače vremena.

| Naredba | Opis |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Stvara ili ažurira strategiju |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Pregled ili brisanje strategija |
| `rdc backup schedule -m <machine>` | Postavlja strategije; `--dry-run` unaprijed prikazuje mjerače vremena |
| `rdc backup run [<name>] -m <machine>` | Odmah pokreće strategije |
| `rdc backup status [<name>] -m <machine>` | Stanje mjerača vremena, nedavni rezultati i repozitoriji čije se sigurnosno kopiranje zaustavilo |
| `rdc backup cancel [<name>] -m <machine>` | Otkazuje kopiranja u tijeku |

## Premještanje repozitorija među strojevima

| Naredba | Opis |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Kopira na drugi stroj kao artefakt sigurnosne kopije |
| `rdc repo pull <repo>@<machine> --from <machine>` | Dohvaća s drugog stroja; `--up` ga pokreće |
| `rdc repo migrate <repo> --to <machine>` | Premješta repozitorij i ažurira DNS |
| `--checkpoint` | U ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska |
| `--provision <provider>` | Stvara odredište kod pružatelja usluga u oblaku |
| `--bwlimit <limit>` | Ograničava propusnost prijenosa, primjerice `10M` |
| `--skip-dns` | Kod migrate: ostavlja DNS nepromijenjen |

Kopija poslana naredbom push sprema se kao artefakt sigurnosne kopije. Pokreće se naredbom `rdc backup restore`.

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations)
- [Podsjetnik za RDC CLI](/hr/docs/rdc-cheat-sheet)
