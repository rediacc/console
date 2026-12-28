---
title: "Repozitoriji"
description: "Stvarajte, montirajte, ispisujte, forkajte i brišite šifrirane repozitorije na udaljenim strojevima."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: hr
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repozitoriji

Repozitorij je šifrirana, izolirana cjelina na udaljenom stroju, s vlastitim ključem koji se čuva u konfiguraciji kupca. Nakon montiranja pruža izolirani datotečni sustav za podatke aplikacije, zaseban Docker daemon, odvojen od daemona na računalu domaćinu, i privatni mrežni raspon s vlastitom adresom za svaku uslugu.

## Stvaranje repozitorija

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` i `--size` (primjerice `5G` ili `50G`) obavezni su. Naredba generira vrijednosti repozitorija, među njima:

- **GUID repozitorija**: identificira repozitorij na stroju.
- **Ključ diska**: zaporka koja otvara disk repozitorija i njegove sigurnosne kopije. Čuva se u konfiguraciji kupca, u polju `credential`, i ne pohranjuje se na stroju.

> **Sigurno pohranite ključ diska.** Ako izgubite ključ diska, podatke nije moguće obnoviti.

## Montiranje i daemontiranje

Montiranje je dio postavljanja: `rdc repo up` dešifrira i montira repozitorij, a zatim pokreće njegov Rediaccfile. Zasebne naredbe za montiranje nema.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

Zastavica `--checkpoint` u ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska. Za pokretanje i zaustavljanje pogledajte [Usluge](/hr/docs/services).

## Provjera stanja i popis

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Popis prikazuje stupac `Type`:

| Vrsta | Značenje |
|---|---|
| `grand` | Repozitorij najviše razine |
| `fork` | Fork drugog repozitorija |
| `unknown` | CLI ne može razvrstati repozitorij; obično je to ostatak prekinute operacije |

Nepoznate zapise uklonite naredbom [`rdc machine prune --prune-unknown`](/hr/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Fork je novi, neovisan repozitorij s vlastitim GUID-om i vlastitim mrežnim rasponom. Nepromijenjene podatke dijeli sa svojim izvornikom, pa je spreman za nekoliko sekundi bez obzira na veličinu, a dodatni disk zauzima tek kako se mijenja.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Fork počinje s ključem diska i podacima izvornika, uključujući vjerodajnice pohranjene u datotekama. Pogledajte [Što Rediacc ne izolira](/hr/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Tajne, pristup GPU-u i dodijeljene ovlasti ne kopiraju se. Fork počinje bez njih. Pogledajte [Tajne](/hr/docs/repositories-secrets).
- `--no-wait` vraća se čim se spremnici pokrenu. Napredak pratite naredbom `rdc machine status <machine> --containers`.

Za zamrzavanje, imenovanje i spajanje forkova poput Git commitova pogledajte [Grananje kao u Gitu](/hr/docs/repo-branching).

## Popravak vlasništva

Datoteke prenesene s radne stanice zadržavaju vlasništvo lokalnog korisnika. Prenesite vlasništvo na univerzalnog korisnika `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` postavlja drugog vlasnika. `--root-owned` tom vlasniku prenosi datoteke u vlasništvu korisnika root; `--dry-run` služi za pregled unaprijed, a `--undo` za poništavanje. Kada to koristiti, pokazuje [Vodič za migraciju](/hr/docs/migration).

## Provjera i primjena predloška

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` provjerava cjelovitost datotečnog sustava. `template list` prikazuje dostupne predloške.

## Brisanje

```bash
rdc repo delete my-app
```

Aplikacija se zaustavlja, a njezin stroj čuva disk najmanje 7 dana. Do tada se može vratiti sa svojim podacima, tajnama i sigurnosnim kopijama u oblaku:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Fork se briše odmah i njegovi se podaci ne mogu vratiti. Osoba može odmah izbrisati i aplikaciju, uz `--now` za terminalom. AI agent to ne može.

Dodajte `--dry-run` za pregled unaprijed. Uz `--now` dodajte `--purge-backups` da bi se njezine sigurnosne kopije u oblaku izbrisale nakon [odgode brisanja](/hr/docs/backup-restore-retention#delayed-destruction), prema zadanim postavkama 7 dana, umjesto da čekate njihov istek.

## Povezano

- [Pohrana i veličina](/hr/docs/repositories-storage): promjena veličine, trim i automatsko povećavanje
- [Ograničenja resursa](/hr/docs/repositories-limits): memorija, CPU, I/O i RAM volumen
- [Tajne](/hr/docs/repositories-secrets): vjerodajnice u trenutku postavljanja
- [Premještanje repozitorija](/hr/docs/repositories-migrate): tijek premještanja i čišćenje
- [Usluge](/hr/docs/services)
