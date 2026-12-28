---
title: "Kopije između strojeva"
description: "Pošaljite repozitorij na drugi stroj, povucite ga natrag, pogledajte što je push ostavio i premjestite repozitorij s jednog stroja na drugi."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: hr
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopije između strojeva

`rdc repo push` i `rdc repo pull` kopiraju šifrirani repozitorij preko SSH-a između dva stroja koja su već u konfiguraciji. U samo kopiranje nisu uključeni ni poslužitelj korisničkih računa ni pohrana u oblaku. Obje naredbe zahtijevaju valjanu licencu repozitorija, a dovoljna je besplatna licenca ([Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations)). Za povijest stanja u određenim trenucima upotrijebite [snimke stanja](/hr/docs/backup-restore-snapshots).

Svaka naredba djeluje na jedan repozitorij, naveden referencom (`name`, `name:tag` ili `name@machine`). Ne postoji oblik za sve repozitorije.

## Fork na drugom stroju

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Naredba izrađuje privremeni fork, šalje ga na `server-1`, uklanja privremeni fork s prvog stroja i pokreće kopiju na drugom. Konfiguracija je bilježi kao `my-app-server-1:staging`. Bez `--up` kopija se ne pokreće.

- Izvornik nastavlja raditi i ne mijenja se.
- Prenose se svi podaci aplikacije, uključujući pohranjene lozinke. Ograničenja resursa ne prenose se.
- Nakon prekida ponovno pokrenite istu naredbu. Nastavlja ondje gdje je stala.

Ako `server-1` nema domenu, kopija nema javnu adresu. Dodijelite je ovako:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Slika se kopira s istim GUID-om, pa je to sigurnosna kopija ili premještanje, a ne fork. Za neovisnu kopiju [napravite fork na drugom stroju](#a-fork-on-another-machine). Prvi push prenosi cijelu sliku. Kasniji pushevi šalju samo promijenjene blokove u odnosu na zadržanu osnovnu sliku, bez ikakvih zastavica. Kopija na odredište stiže kao artefakt sigurnosne kopije, a ne kao pokrenuti repozitorij. U repozitorij je pretvorite ovako:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opcija | Učinak |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Odredište. Naziv pohrane se odbija |
| `--provision <provider>` | Stvara odredište kod pružatelja usluga u oblaku ako ne postoji |
| `--checkpoint` | U ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska |
| `--force` | Prepisuje postojeću sigurnosnu kopiju |
| `--bwlimit <limit>` | Ograničenje prijenosa, primjerice `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Izričit odabir osnovne slike ili strategije prijenosa promijenjenih blokova |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Ako je repozitorij montiran, daemontirajte ga. Pull odbija zamijeniti repozitorij koji je u upotrebi, uključujući repozitorij temeljen na direktoriju.
2. Pokrenite pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` i `--strategy` isti su kao kod pusha.
3. Dodajte `--up` da istom naredbom montirate i postavite repozitorij ili nakon toga pokrenite `rdc repo up`.

## Kad bi kopija na odredištu mogla biti novija

Push ili pull zamjenjuje kopiju na svojem odredištu samo kad je ta kopija ranije stanje onoga što se šalje. Tako je pri svakom uobičajenom osvježavanju i ne postavlja se nikakvo pitanje.

| Kopija na odredištu | Što se događa |
|-----------------------------|--------------|
| Ona je ono što je ondje ostavio raniji prijenos odavde | Zamjenjuje se |
| Otad je ondje korištena ili je na njezino mjesto stavljeno nešto drugo | Prijenos se odbija prije nego što se išta pošalje, i uz `--force` |
| Ništa ne dokazuje koja je starija | Sklanja se na stranu, a prijenos se nastavlja |

Rezultat prijenosa navodi kopiju koja je sklonjena na stranu, s njezinom veličinom i posljednjim zapisom. Ona ostaje dok je osoba ne izbriše. `rdc machine health` prijavljuje je, a prijavljuje i odbijene prijenose, s izlaznim kodom 1 dok netko ne odluči. Na stroju koji drži kopiju ovo prikazuje svaku takvu kopiju s naredbama koje je vraćaju ili brišu:

```bash
sudo renet repository put-aside --list
```

Prvi prijenos nakon ažuriranja može jednom skloniti kopiju na stranu, jer nijedan raniji nije ostavio zapis. Za svaki se repozitorij čuva jedna kopija. Kad je druga upitna, prijenos se odbija.

Pokretanje pričuvne (standby) kopije računa se kao njezino korištenje i sljedeći push na nju se odbija. Da biste isprobali pričuvnu kopiju, ondje napravite fork kopije i pokrenite fork.

Zapis se računa prema svom vremenu. rdc ne vidi zapis koji datoteci u repozitoriju temeljenom na direktoriju vraća točno njezino staro vrijeme, kao što to mogu `rsync --inplace -t` ili VeraCrypt spremnik.

Pull ne provjerava unaprijed slobodan prostor. Na stroju koji povlači potrebno mu je do veličine repozitorija. Kad se disk napuni, pull ne uspijeva, ono što je dohvatio uklanja se, a tamošnja kopija ostaje kakva je bila.

To odlučuje rdc koji pokreće prijenos, stoga svako računalo i svaki posao koji šalje push trebaju aktualan rdc.

## Pogledajte što je push ostavio

```bash
rdc repo list --machine server-1
```

Kopija se pojavljuje pod vlastitim nazivom. Drugi redak, samo s GUID-om, zadržana je osnovna slika, zahvaljujući kojoj sljedeći push šalje samo promjene. `rdc backup list --machine <machine>` čita samo mape `hot/` i `cold/` zakazanih izvođenja, pa ne prikazuje kopiju poslanu pushem.

## Premještanje

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Premještanje prenosi podatke u dvije faze: glavnina se kopira dok repozitorij radi, a zatim se on nakratko zaustavlja radi prijenosa razlika. Repozitorij se premješta: na starom stroju nakon toga ništa ne radi. Njegov se disk ondje čuva najmanje 7 dana, a uz `--keep-source` dok ga osoba ne izbriše. Pogledajte [stari disk](/hr/docs/repositories-migrate#the-old-disk). Push ne dira izvor.

| Opcija | Učinak |
|--------|--------|
| `--provision <provider>` | Stvara odredište kod pružatelja usluga kao što je `hetzner` ili `linode` |
| `--checkpoint` | U ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska |
| `--skip-dns` | Preskače ažuriranje DNS zapisa |
| `--bwlimit`, `--delta-base`, `--strategy` | Kao kod pusha |

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Preuzimanje sigurnosne kopije](/hr/docs/backup-download)
- [Repozitoriji](/hr/docs/repositories)
