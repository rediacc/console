---
title: "Čuvanje sigurnosnih kopija i pohrana"
description: "Odredite koliko povijesti snimki stanja čuvati, odgodite destruktivne zahtjeve i očitajte pohranu u upotrebi i pohranu na čekanju."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: hr
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Čuvanje sigurnosnih kopija i pohrana

Poslužitelj provodi pravila čuvanja nad spremištem blokova, pa čišćenje na strani klijenta nije potrebno. Pravilo pripada lozi repozitorija: repozitorij i njegovi forkovi dijele jednu povijest, a pravilo postavljeno na naziv obuhvaća cijelu obitelj. Svaki tok sigurnosnih kopija (jedan repozitorij na jednom stroju) dodatno je zaštićen sam za sebe, pa čuvanje nikada ne uklanja najnovije snimke stanja toka ni njegovo trenutačno sidro, a fork koji čisti svoju povijest ne može potrošiti minimum drugog toka.

Ako pravilo nije određeno, vrijedi zadano pravilo poslužitelja ili paketa.

## Određivanje pravila

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Pročitajte pravilo koje je na snazi i njegovo podrijetlo pomoću `rdc backup retention my-app`. Bez naziva naredba ispisuje samo pravila koja su postavljena, s aplikacijom i njezinim forkovima u jednom retku.
2. Pokrenite `preview` da vidite što bi sljedeće čišćenje izbrisalo i koliko bi prostora oslobodilo. Ništa se ne briše.
3. Pokrenite `set` s barem jednim uvjetom. `set` zamjenjuje sve uvjete, pa svaki put navedite cijelo pravilo, a `set` bez uvjeta se odbija.
4. Pokrenite `clear` za povratak na zadano pravilo. Tada vrijedi zadano pravilo, a ono briše i starije sigurnosne kopije. Uz razdoblje odgođenog brisanja promjena može stupiti na snagu kasnije.

| Uvjet | Čuva |
|------|-------|
| `--keep-last <n>` | Najnovije snimke stanja |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Najnoviju snimku stanja za svako od toliko razdoblja |
| `--keep-within <duration>` | Svaku snimku stanja unutar tog raspona od najnovije u toku, na primjer `24h` |
| `--stream <id>` | Primjenjuje pravilo na jedan tok |

Strategija može nositi pravilo za svoje repozitorije: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, a `--retention none` ga uklanja. Ono se primjenjuje na aplikacije koje obuhvaća sama strategija. Strategija koja obuhvaća samo fork ne postavlja nikakvo pravilo, jer fork dijeli povijest svoje aplikacije. Iz istog razloga pravilo na aplikaciji uklanja i stare sigurnosne kopije njezinih forkova.

Kad dvije strategije s različitim pravilima obuhvaćaju istu aplikaciju, ne šalje se nijedno od tih pravila, a `rdc backup schedule` navodi obje strategije. Dajte im isti `--retention`, izostavite aplikaciju iz jedne ili postavite pravilo za samu aplikaciju pomoću `retention set`. Pravilo koje je već na snazi ostaje do tada, a `rdc backup retention clear my-app` vraća zadano pravilo.

Zaštićene su i najnovije snimke stanja koje su prošle provjeru, pogledajte [Provjera i popravak](/hr/docs/backup-restore-verify).

Jednu snimku stanja uklanjate pomoću `rdc backup snapshots delete my-app <snapshot-id>`. Podaci koje je koristila samo ona uklanjaju se 7 dana nakon [odgode brisanja](#delayed-destruction). Brisanje snimke stanja forka pod nazivom njegove aplikacije odbija se, pa navedite fork, primjerice `my-app:test`. Kada repozitorij snimke stanja više nije u konfiguraciji, briše je osoba u terminalu i upisuje njezin ID.

## Nakon brisanja repozitorija

| Izbrisano | Sigurnosne kopije u oblaku |
|---------|-------------------|
| Aplikacija, kada je briše osoba koja to odobrava pristupnim ključem | One ostaju kakve jesu sve dok ne prođe 7 dana nakon što stroj oslobodi disk, ili do završetka [odgode brisanja](#delayed-destruction) ako je to kasnije. Zatim se 3 najnovije snimke stanja svakog toka čuvaju 90 dana, a onda istječu |
| Aplikacija, kada je briše skripta ili AI, ili bez tog odobrenja | Ostaju i ubrajaju se u kvotu paketa dok ih osoba ne izbriše |
| Aplikacija, uz `rdc repo delete my-app --now --purge-backups` | Sve se brišu kada odgoda završi, i one njezinih forkova. To može učiniti samo osoba. U skripti se aplikacija briše, njezine sigurnosne kopije ostaju, a naredba završava pogreškom koja navodi naredbu kojom ih osoba može izbrisati |
| Fork | Ostaju i ubrajaju se u kvotu paketa dok ih osoba ne izbriše ili ih ne uklone pravila čuvanja aplikacije |

Stroj čuva disk aplikacije najmanje 7 dana, a uz `--now` ga uopće ne čuva.

Snimke stanja izbrisanog forka pohranjene su zajedno sa snimkama njegove aplikacije. Osoba ih briše jednu po jednu, kao što je opisano gore. `rdc backup purge my-app` briše ih sve zajedno, sa svim sigurnosnim kopijama aplikacije, kada završi odgoda brisanja.

### Aplikacija je već izbrisana

Nakon brisanja uz `--now`, `rdc backup purge my-app` i dalje radi. Nakon svakog drugog brisanja naziv aplikacije više nije u konfiguraciji, pa se njezine sigurnosne kopije brišu prema njezinu ID-u:

```bash
rdc backup purge --lineage <id>
```

1. Uzmite naredbu s ID-om iz ispisa brisanja ili pokrenite `rdc backup purge my-app`, koja je navodi. ID-ove prikazuje i `rdc backup usage`.
2. Upišite ID još jednom kada ga naredba zatraži.
3. Da biste to poništili prije nego što odgoda završi, pokrenite istu naredbu uz `--cancel`.

Kada su forkovi aplikacije još u konfiguraciji, brišu se i njihove sigurnosne kopije, a to može učiniti samo osoba za terminalom. Bez svojih sigurnosnih kopija aplikacija se i dalje može vratiti pomoću `rdc repo undelete` dok njezin stroj čuva disk.

## Odgođeno uništavanje

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Uz razdoblje od `D` dana (od 0 do 30, prema zadanim postavkama 7), brisanje snimke stanja, čišćenje repozitorija (`rdc backup purge`) i promjena pravila nakon koje se čuva manje čekaju `D` dana i do tada se mogu poništiti pomoću `undelete` ili `purge --cancel`. Dok čeka, iz izbrisane se snimke stanja i dalje može obnavljati, a vlasnik i administratori odmah dobivaju obavijest. Promjena nakon koje se čuva više primjenjuje se odmah. Čišćenje briše podatke kada razdoblje završi. Nakon brisanja snimke stanja ili promjene nakon koje se čuva manje podaci se uklanjaju `D + 7` dana nakon zahtjeva.

Ograničenja: razdoblje provodi poslužitelj korisničkih računa, a ne spremište objekata, pa ovo nije WORM pohrana. Ne štiti od vlasnika ili administratora koji pričeka da razdoblje istekne, ni od gubitka same pohrane kada postoji samo jedno odredište.

## Pohrana u upotrebi i na čekanju

`rdc backup usage` prikazuje dvije vrijednosti. Pohrana u upotrebi ono je što sačuvane snimke stanja mogu obnoviti i samo se ona ubraja u kvotu paketa. Pohrana na čekanju je prostor koji više ne navodi nijedna sačuvana snimka stanja, zadržan 7 dana prije brisanja i ne naplaćuje se.

Pohrana na čekanju ograničena je na dvostruku kvotu paketa. Iznad te granice toku koji je spremio podatke prije manje od 60 minuta odbija se novi prijenos dok se čekanje ne isprazni, a to pokretanje propušta svoj [cilj zaštite](/hr/docs/backup-restore-critical). Tok koji se pokreće svaki sat ili rjeđe nikada se ne odbija. `rdc backup reconcile --check` uspoređuje evidenciju pohranjenih bajtova sa spremištem i završava s izlaznim kodom 1 ako postoji razlika.

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Čišćenje](/hr/docs/pruning)
- [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations)
