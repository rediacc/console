---
title: "Premještanje repozitorija"
description: "Premjestite repozitorij na drugi stroj uz kratak zastoj i očistite ostatke nakon neuspjelih operacija."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: hr
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Premještanje repozitorija

`rdc repo migrate` premješta repozitorij s jednog stroja na drugi. Prva kopija izrađuje se dok aplikacija radi. Zatim se aplikacija zaustavlja, prenose se promjene nastale u međuvremenu i aplikacija se pokreće na novom stroju. Zastoj čine zaustavljanje aplikacije, to posljednje kopiranje i pokretanje na novom stroju, obično od nekoliko sekundi do nekoliko minuta.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kako teče premještanje

1. **Prethodno kopiranje.** Podaci se prenose dok repozitorij i dalje radi na izvoru.
2. **Prebacivanje.** Repozitorij se zaustavlja na izvoru, posljednji prolaz sinkronizira preostale promjene i repozitorij se pokreće na cilju.
3. **Preusmjeravanje.** Usmjeravanje pokazuje na novi stroj i DNS se ažurira, osim ako je naveden `--skip-dns`.

Aplikacija se premješta zajedno sa svojim forkovima. Najprije se kopiraju svi, dok rade. Zatim se svaki zasebno zaustavlja, premješta i pokreće, aplikacija prva. Kad je disk šifriran, a u konfiguraciji nema lozinke za njega, lozinka se traži prije nego što se išta kopira.

Oba stroja trebaju verziju Rediacca koja podržava ovo premještanje. Kad jedan ima stariju verziju, ništa se ne kopira, a naredba imenuje stroj koji treba ažurirati: `rdc machine setup <machine>`.

## Stari disk

Stari stroj čuva disk svake aplikacije najmanje 7 dana nakon njezina pokretanja na novom stroju. Disk ostaje dulje kad je stari stroj u međuvremenu isključen, jer se računaju samo sati u kojima radi. Ništa se s njega ne pokreće. `rdc repo deleted list` prikazuje ga zajedno s vremenom kada će najranije biti uklonjen. Uz `--keep-source` ostaje dok ga osoba ne izbriše za terminalom: `rdc repo delete my-app@server-1 --now`.

Da biste aplikaciju premjestili natrag sa svime što je od tada zapisano, upotrijebite istu naredbu u suprotnom smjeru. To je moguće odmah. Dok stari disk postoji, prenose se samo razlike:

```bash
rdc repo migrate my-app --to server-1
```

Stari se disk pritom samo čita. Zadržava vlastiti rok uklanjanja, pa stari stroj tada ima dva diska aplikacije: onaj koji se koristi i stariji. `rdc repo deleted list` imenuje oba. Osoba za terminalom briše stariji naredbom `rdc repo delete my-app@server-1 --old-disk`. Do tada se aplikacija ne može izbrisati ni ponovno premjestiti.

Da biste uzeli stari disk kakav jest, bez onoga što je od tada zapisano, najprije izbrišite aplikaciju na novom stroju, kako se novi podaci nikada ne bi istodobno zapisivali u dvije njezine kopije, a zatim vratite stari disk:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Aplikacija koja ima forkove pri brisanju se navodi sa svojom oznakom, ovdje `my-app:latest@server-2`.

## Kad se premještanje prekine

Naredba kaže gdje su aplikacija i svaki fork: na starom stroju, na novom ili zaustavljeni na pola puta s potpunim podacima. Uz svaki stoji naredba kojom se nastavlja. U većini slučajeva to je ponovno ista naredba `rdc repo migrate`, koja pita oba stroja i nastavlja ondje gdje je premještanje stalo. `rdc repo status my-app` navodi i premještanje koje još nije završeno, s oba daljnja puta: naredbom koja ga dovršava i naredbom kojom se od njega odustaje.

Da biste odustali od premještanja dok je aplikacija još na starom stroju, navedite isti cilj uz `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Aplikacija ostaje gdje jest, a kopija koja čeka na cilju briše se. Naredba također kaže što od aplikacije i njezinih forkova radi. Prekinuto premještanje ostavlja zaustavljenim ono što je prije njega bilo zaustavljeno. Neposredno nakon prekida stroj možda još ponovno pokreće aplikaciju: naredba tada traži da je ponovite za nekoliko minuta. Odustajanje od premještanja koje je odmaklo dalje odbija se, a poruka navodi naredbu koja ga dovršava. `--abandon` radi i za aplikaciju koja je u međuvremenu izbrisana na svom starom stroju. Od takvog premještanja može odustati samo čovjek, i to samo dok stari stroj dokazuje da i dalje ima cijeli disk.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opcije

| Opcija | Opis |
|---|---|
| `--to <place>` | Odredišni stroj ili klaster |
| `--provision <provider>` | Najprije priprema cilj kod pružatelja usluga u oblaku, na primjer `hetzner` ili `linode` |
| `--checkpoint` | U ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska |
| `--bwlimit <limit>` | Ograničenje prijenosa, na primjer `12.5M`, `12Mi` ili `100Mbps` |
| `--skip-dns` | Ostavlja DNS zapise nepromijenjenima |
| `--keep-source` | Čuva stari disk dok ga osoba ne izbriše. Bez te opcije uklanja se nakon najmanje 7 dana |
| `--abandon` | Odustajanje od prekinutog premještanja dok je aplikacija još na starom stroju |
| `--delta-base <guid>`, `--strategy <strategy>` | Napredno upravljanje prijenosom razlika pri prebacivanju. Pogledajte [prijenos razlika](/hr/docs/repo-branching-delta) |

## Push ili migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacija | Kopiranje | Premještanje |
| Izvor nakon toga | Nepromijenjen | Zaustavljen, njegov se disk čuva najmanje 7 dana, a uz `--keep-source` dok ga osoba ne izbriše |
| Zastoj | Nema | Kratko prebacivanje |
| Ažuriranje DNS-a | Ne | Da, osim uz `--skip-dns` |
| Uobičajena namjena | Sigurnosna kopija, probni klon | Zamjena stroja |

## Čišćenje ostataka

Nakon brisanja repozitorija ili oporavka od neuspjelih operacija mogu ostati napušteni direktoriji montiranja i datoteke zaključavanja. Najprije ih pregledajte, a zatim uklonite:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Uklanjaju se samo resursi bez odgovarajuće slike repozitorija, a direktoriji montiranja koji nisu prazni nikada se ne uklanjaju. Sve opcije pogledajte na stranici [Čišćenje](/hr/docs/pruning).

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [Vodič: migracija uživo](/hr/docs/tutorial-live-migration)
- [Vodič za migraciju](/hr/docs/migration)
