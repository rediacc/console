---
title: "Pravila za migraciju uživo"
description: "Što rdc u ovoj verziji radi sa zastavicama --checkpoint i --skip-checkpoint te što je zastavici --checkpoint dosad bilo potrebno."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: hr
sourceHash: "9bf150bef905c00f"
---

# Pravila za migraciju uživo

> Zastavica `--checkpoint` u ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska. Ova stranica opisuje što bi se u nekoj kasnijoj verziji moglo vratiti.

| Naredba | Učinak |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo push <repo> --to <machine> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo up <repo> --skip-checkpoint` | U ovoj verziji nema učinka: aplikacija se uvijek pokreće sa svojeg diska. |

## U kasnijoj verziji

Ta bi se zastavica u nekoj kasnijoj verziji mogla vratiti. Ovo joj je dosad bilo potrebno.

Kontrolna točka i obnova (CRIU) spremaju stanje memorije pokrenutih spremnika kako bi nastavili gdje su stali, na istom ili drugom stroju. Uključuje se za svaki spremnik zasebno, a aplikacije moraju podnijeti prekide veza koje obnova uzrokuje.

### Uključivanje oznakom

Dodajte `rediacc.checkpoint=true` svakom spremniku čije stanje procesa treba sačuvati. Spremnici bez te oznake, primjerice baze podataka i predmemorije, pokreću se ispočetka i oporavljaju vlastitim mehanizmima (write-ahead dnevnik ili append-only datoteka). CRIU instalira `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nemojte ručno postavljati capabilities za CRIU. `renet compose` dodaje minimum potreban označenom spremniku: mali skup dodatnih capabilities, bez AppArmor ograničenja i korisnički imenski prostor domaćina. Spremnici bez oznake zadržavaju stroži zadani način rada. Zadani seccomp profil za Docker ostaje na snazi.

### Tijekovi s kontrolnom točkom

`repo up` automatski obnavlja podatke kontrolne točke ako postoje. Slika memorije obnavlja se samo ako na disku ništa nije radilo otkad je snimljena. Inače se aplikacija pokreće sa svojeg diska, a rdc to javlja. Obnova poštuje `depends_on` iz compose datoteke: najprije se pokreću baze podataka i postaju ispravne, a zatim se obnavljaju označeni aplikacijski spremnici.

Obnovljeni procesi koji drže adrese izvornika umjesto toga dolaze do vlastitih usluga forka, pa koriste podatke forka, a nikada podatke izvornika.

### Aplikacije koje preživljavaju obnovu

- **TCP veze nakon obnove više ne vrijede.** Nijedan podržani tijek ne čuva uspostavljene veze, pa svaka trajna veza (poolovi veza s bazom, websocketi, redovi čekanja) mora obraditi `ECONNRESET` i ponovno se spojiti.
- Koristite biblioteke za pool veza koje se automatski ponovno spajaju.
- Dodajte zaštitnu mrežu za pogreške zastarjelih socketa koje podižu unutarnji dijelovi biblioteka, primjerice obrađivač `uncaughtException` u Node.js-u.
- Ne dirajte politike ponovnog pokretanja. Njima se upravlja automatski.
- Na druge se usluge spajajte po nazivu usluge, a ne po Docker DNS nazivima.

[Predložak heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) referentna je implementacija.

### Ograničenja kontrolnih točaka i obnove

Kontrolne točke imaju ova ograničenja:

- **Jezgra.** Linux 6.1 ili noviji na oba stroja.
- **Mreža domaćina.** Za spremnike s prilagođenim mrežnim konfiguracijama ne mogu se stvoriti kontrolne točke.
- **Memorija.** Kontrolna točka velika je koliko i rezidentna memorija procesa. Proces koji u predmemoriji drži 4 GB daje kontrolnu točku od 4 GB.
- **Fork uživo na istom stroju.** `rdc repo fork <name> --tag <tag> --checkpoint`, a zatim `rdc repo up`, radi dok je izvornik pokrenut. Obnovljeni procesi preusmjeravaju se s adresa izvornika na vlastite adrese forka, a prva ponovna upotreba obnovljene TCP veze i dalje ne uspijeva.

## Povezano

- [Pravila za Rediacc](/hr/docs/rules-of-rediacc)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Repozitoriji](/hr/docs/repositories)
- [Vodič: migracija uživo](/hr/docs/tutorial-live-migration)
