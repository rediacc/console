---
title: "Preuzimanje sigurnosne kopije"
description: "Kopirajte šifriranu sliku repozitorija u lokalni direktorij ili na vanjski disk, čuvajte jednu datoteku po snimci stanja ili sliku rekonstruirajte iz spremišta kopija bez stroja."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: hr
sourceHash: "081d4435f059ca03"
---

# Preuzimanje sigurnosne kopije

`rdc backup download` sprema kopiju šifrirane slike repozitorija u lokalni direktorij ili na vanjski disk. Kopija je isti šifrirani sadržaj koji se nalazi na stroju, a ključ diska koji ga otvara ostaje u konfiguraciji, pa ga sačuvajte upisom u [pohranu konfiguracija](/hr/docs/config-storage). Bez ključa diska slika se ne može otvoriti.

## Preuzimanje sa stroja

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Montirajte disk. `--to` mora biti postojeći direktorij u koji se može pisati i nikad se ne stvara automatski.
2. Pokrenite naredbu. Pri svakom pokretanju privremeno se snima stanje repozitorija, razlike se šalju pomoću rsynca, a sha256 uspoređuje se sa snimkom na stroju.
3. Sliku ćete pronaći u `<machine>/<name>.<tag>.<time>.img`, a uz nju je datoteka `.state.json`.

Svako pokretanje zapisuje vlastitu datoteku, pa ranije kopije ostaju. Da uštedite prijenos i prostor, dodajte `--update`: pokretanje tada rsync deltom pretvara najnoviju raniju kopiju u novu snimku, a na odredištu treba mjesta za jednu kopiju, ne dvije. Starija kopija nakon toga više ne postoji, a ispis navodi obje snimke. `--update <file>` bira drugu kopiju. Slobodni prostor provjerava se unaprijed.

Korisne zastavice: `--all -m <machine>` kopira svaki grand repozitorij na stroju (`--include-forks` dodaje forkove), `--bwlimit <rate>` ograničava propusnost (`100Mbps`, `12.5M`), `--checkpoint` najprije zamrzne repozitorij, `--retries <n>` određuje broj ponovnih pokušaja nakon mrežne pogreške (zadano 3), `--skip-verify` preskače usporedbu sha256, a `--skip-space-check` samo upozorava umjesto da odbije kad slobodnog prostora možda nema dovoljno.

### Prekinuta pokretanja

Datoteka stanja bilježi `status`, koji ostaje `incomplete` (neupotrebljivo) dok se pokretanje ne provjeri. Nakon prekida ponovno pokrenite istu naredbu. Šalju se samo razlike, a naredba završava s kodom 0 kad status postane `complete`.

### Preduvjeti i diskovi

Za prijenos je lokalno potreban rsync 3.1.3 ili noviji, a SFTP se ne koristi kao zamjena. Na macOS-u pokrenite `brew install rsync`, jer ugrađeni openrsync to ne može. Na Windowsu instalirajte MSYS2 s rsyncom ili upotrijebite desktop aplikaciju. FAT32 ne može sadržavati datoteku veću od 4 GiB, pa se pokretanje odbija. exFAT bez podrške za datoteke s prazninama (sparse) sprema punu prividnu veličinu.

## Preuzimanje iz spremišta kopija

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` rekonstruira sliku iz spremišta blokova bez ikakvog stroja. Prima točno jedan naziv repozitorija i nijednu od gore navedenih zastavica za preuzimanje sa stroja, jer dohvat iz spremišta provjerava svaki blok i sam se nastavlja.

- **Token.** `REDIACC_TOKEN` treba opsege `backup:read` i `backup:restore`. Prijava iz CLI-ja nikad ne nosi `backup:restore`, pa ga kao vlasnik ili administrator organizacije stvorite za tim na stranici Tokeni na portalu.
- **Snimka stanja.** Dohvaća se najnovija snimka imenovanog repozitorija. Fork ima vlastite snimke stanja, pa ga navedite kao `name:tag`. `--at <time|snapshot>` bira drugu, a `--from <storeId>` čita jedno imenovano [spremište](/hr/docs/backup-destinations).
- **Skripta.** Kada sigurnosne kopije repozitorija dolaze s dva stroja, a `rdc` ne može odrediti na koji se misli, naredba iz skripte se odbija. Stroj navedite jednom, kao `mail@<machine>`, i ista naredba radi svake noći. Za stroj koji nije u konfiguraciji odbijanje ispisuje kod koji se koristi umjesto njegova naziva.
- **Nastavak.** Prekinuti dohvat čuva djelomičnu kopiju, a ista naredba nastavlja.

Slika se zapisuje u `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` čine UTC vrijeme snimke i kratki ID, pa svaka snimka ima vlastitu datoteku i jedno preuzimanje nikad ne mijenja drugo. Izvan Linuxa slika ostaje šifrirana i ne može se lokalno otvoriti, pa je naredbom `rdc backup upload` pošaljite na Linux stroj.

Radi uštede prijenosa i prostora `--update <file>` pretvara stariju sliku u istom direktoriju u dohvaćenu snimku. Starija slika nakon toga više ne postoji, a ispis navodi obje snimke.

## Vraćanje kopije na stroj

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` šalje preuzetu sliku na stroj i registrira je kao novi repozitorij. Prijenos se nakon prekida nastavlja, a stroj prije postavljanja slike provjerava sha256 i potvrđuje da je riječ o valjanom šifriranom repozitoriju. Datoteka stanja uz sliku daje ključ diska, a ako se ta datoteka izgubi, `--from-repo <name>` navodi repozitorij koji ga daje. Ostale zastavice: `--as <name>` daje naziv repozitoriju, `--datastore <name>` bira spremište podataka, `--up` ga pokreće, `--bwlimit` i `--retries` rade kao kod preuzimanja, a `--skip-verify` preskače usporedbu sha256.

Prenesena slika vlastiti su podaci kupca koji se vraćaju. Njezina prva licenca nikad ne čeka zbog broja strojeva, čak ni kad se repozitorij pokrene danima kasnije ili s drugog računala s istom konfiguracijom. Ako korisnički račun ne poznaje repozitorij iz kojeg je slika kopirana, licenca se računa kao nova radnja, a `rdc` to kaže prije prijenosa. Stariji `rdc` koji promijeni konfiguraciju prije te prve licence gubi podatak o podrijetlu, pa se licenca tada računa kao nova radnja: najprije ažurirajte svaki `rdc` koji koristi tu konfiguraciju.

## Zaostale snimke prijenosa

Prijenos koji je nasilno prekinut može za sobom ostaviti snimku stanja. `rdc machine prune <machine>` je uklanja (`--dry-run` je najprije ispisuje).

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Kopije između strojeva](/hr/docs/backup-restore-machine-copy)
- [Čišćenje](/hr/docs/pruning)
