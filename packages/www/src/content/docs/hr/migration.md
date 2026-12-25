---
title: "Vodič za migraciju"
description: "Premjestite postojeći projekt s njegovim datotekama, Docker uslugama i bazama podataka u šifrirani repozitorij Rediacc."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: hr
sourceHash: "4501bb7c04b05623"
---

# Vodič za migraciju

Postojeći projekt, bio on na tradicionalnom poslužitelju ili razvojnom računalu, prelazi u šifrirani repozitorij u šest koraka: stvorite repozitorij, prenesite datoteke, popravite vlasništvo, dodajte datoteku Rediaccfile, prilagodite compose datoteku i pokrenite usluge. Potrebni su instaliran [CLI rdc](/hr/docs/installation) i stroj koji je prošao [Postavljanje stroja](/hr/docs/setup).

Repozitorij sadrži aplikaciju i njezine podatke. Operacijski sustav izvornog poslužitelja ne premješta se.

## Najprije provjerite aplikaciju

`rdc repo import-check` provjerava aplikaciju ondje gdje danas radi i priprema njezino preseljenje. Samo čita: na izvoru ništa ne mijenja, ništa ne instalira i ne izvršava nijedan od koraka koje ispiše.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Izvor je Linux stroj koji prihvaća SSH ključ iz konfiguracije. Na njemu nije potrebna naredba `rdc machine setup`. Bez `-m` naredba provjerava računalo na kojem je pokrenuta, a `--path <dir>` provjerava stablo izvornog koda.

Izvješće počinje jednim retkom za svaku aplikaciju i njezinom ocjenom:

| Ocjena | Značenje |
|---------|---------|
| ready | Repozitorij prihvaća compose datoteku takvu kakva je |
| needs changes | Repozitorij je prihvaća nakon navedenih izmjena |
| needs a container first | Aplikacija radi izvan spremnika ili njezin izvorni kod nema Dockerfile |
| cannot be moved as it is | Repozitorij odbija postavku koju aplikacija koristi ili aplikacija radi samo u sustavu Windows |
| unknown | Nešto se nije moglo pročitati, a izvješće navodi što |

Aplikacija s ocjenom ready ili needs changes dobiva i veličinu repozitorija, nacrt datoteke Rediaccfile i naredbe za preseljenje po redu. Izvješće navodi nazive tajni, a njihove vrijednosti nikad ne prikazuje. Na kraju navodi što nije provjereno. Uz `-o json` isto izvješće čita AI agent.

Baza podataka ne smije se kopirati datoteku po datoteku dok zapisuje. Koraci zaustavljaju aplikaciju radi kopiranja i zatim je ponovno pokreću.

Windows stroj ne može se pregledati. Naredba to javlja i umjesto toga ispisuje kontrolni popis. Uz `--path` čita .NET projekte u stablu izvornog koda i navodi koji od njih mogu raditi u sustavu Linux.

## 1. Stvorite repozitorij

Veličinu odredite prema projektu te Docker slikama i podacima spremnika.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Zaustavljeni repozitorij možete povećati naredbom `rdc repo resize`, a pokrenuti naredbom `rdc repo expand`.

## 2. Prenesite datoteke

Montirajte repozitorij bez pokretanja usluga, pregledajte prijenos, a zatim prenesite.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Kasnijim sinkronizacijama koje moraju točno odgovarati lokalnom direktoriju dodajte `--mirror`, koji briše udaljene datoteke kojih lokalno nema. Najprije naredbu pokrenite s `--dry-run`. Više opcija nalazi se na stranici [Alati](/hr/docs/tools).

## 3. Popravite vlasništvo datoteka

Prenesene datoteke i dalje pripadaju lokalnom korisniku. Datoteke repozitorija imaju jednog zajedničkog vlasnika, pa VS Code, terminali i alati imaju jednak pristup. Ova naredba to primjenjuje:

```bash
rdc repo admin ownership my-project
```

Kad postoje Docker spremnici, naredba prepoznaje njihove direktorije s podacima u koje zapisuju i preskače ih jer usluge poput MariaDB ili Nextcloud svoje datoteke drže pod vlastitim korisnicima.

- Pokrenite je nakon prijenosa.
- Pokrenite je ponovno nakon prvog `repo up` kad direktoriji s podacima trebaju biti izuzeti. Dok spremnici nisu pokrenuti, ništa se ne izuzima, a spremnici pri prvom pokretanju ponovno stvaraju svoje podatke.
- `--uid <uid>` odabire drugog vlasnika za naslijeđene datoteke. Za nove repozitorije zadržite zadanu vrijednost.

## 4. Dodajte datoteku Rediaccfile

Datoteka `Rediaccfile` u korijenu projekta određuje kako se usluge pokreću i zaustavljaju.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Upotrijebite `renet compose --`, naredbu Rediacc agenta na stroju, nikad `docker compose` ni `sudo docker`. Taj omotač dodaje mrežu domaćina, adrese po usluzi i otkrivanje usluga na koje se repozitoriji oslanjaju, a sam `docker compose` odbija se pri provjeri. `sudo` usto odbacuje `DOCKER_HOST`, pa se spremnici šalju sustavskom daemonu. Pojedinosti o životnom ciklusu nalaze se na stranici [Usluge](/hr/docs/services).

## 5. Prilagodite compose datoteku

Uklonite mapiranja `ports:` i `network_mode`, a usluge povežite po nazivu. Pojedinosti i primjer prije i poslije nalaze se na stranici [Prilagodba Compose datoteka](/hr/docs/migration-compose).

## 6. Pokrenite usluge

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` montira repozitorij, pokreće njegov Docker daemon i izvršava `up()` iz datoteka Rediaccfile. Kako bi se usluge automatski pokretale nakon ponovnog pokretanja poslužitelja, pokrenite `rdc repo admin autostart enable my-project`. Time se na poslužitelju sprema ključ, pa svatko tko ima root pristup može montirati repozitorij. Pogledajte [Automatsko pokretanje pri podizanju sustava](/hr/docs/services-autostart).

## Baze podataka i ovisnosti

Za projekte s bazom podataka, poput sustava WordPress s bazom MariaDB ili API-ja s bazom Redis, prenesite datoteke, pokrenite `repo up` kako bi spremnici stvorili svoje direktorije s podacima, a zatim popravite vlasništvo. Bazu koja već sadrži podatke zaustavite na izvoru prije kopiranja njezinih datoteka ili je premjestite njezinim alatom za izvoz. Pri prijenosu preskočite `node_modules`, a ovisnosti instalirajte u `up()`.

## Rješavanje problema

| Simptom | Rješenje |
|---------|-----|
| Nakon prijenosa dobivate „Permission denied” | Pokrenite `rdc repo admin ownership my-project` |
| Spremnik je prestao raditi nakon popravka vlasništva | Zaustavite naredbom `rdc repo down`, izbrišite direktorij s podacima tog spremnika i pokrenite `rdc repo up`; spremnik ga ponovno stvara |
| Spremnik se ne pokreće | Pročitajte `rdc repo logs my-project -c <container>` i provjerite je li usluga pokrenuta putem `renet compose` |

## Povezano

- [Prilagodba Compose datoteka](/hr/docs/migration-compose)
- [Usluge](/hr/docs/services)
- [Pravila za Rediacc](/hr/docs/rules-of-rediacc)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
