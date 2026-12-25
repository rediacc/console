---
title: "Pravila za migraciju uživo"
description: "Označite spremnike za kontrolnu točku i obnovu te pišite aplikacije koje preživljavaju obnovu."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: hr
sourceHash: "2ad4f41271fe5115"
---

# Pravila za migraciju uživo

Kontrolna točka i obnova (CRIU) spremaju stanje memorije pokrenutih spremnika kako bi nastavili gdje su stali, na istom ili drugom stroju. Uključuje se za svaki spremnik zasebno, a aplikacije moraju podnijeti prekide veza koje obnova uzrokuje.

## Uključivanje oznakom

Dodajte `rediacc.checkpoint=true` svakom spremniku čije stanje procesa treba sačuvati. Spremnici bez te oznake, primjerice baze podataka i predmemorije, pokreću se ispočetka i oporavljaju vlastitim mehanizmima (write-ahead dnevnik ili append-only datoteka). CRIU instalira `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nemojte ručno postavljati capabilities za CRIU. `renet compose` dodaje minimum potreban označenom spremniku: mali skup dodatnih capabilities, bez AppArmor ograničenja i korisnički imenski prostor domaćina. Spremnici bez oznake zadržavaju stroži zadani način rada. Zadani seccomp profil za Docker ostaje na snazi.

## Tijekovi s kontrolnom točkom

| Naredba | Učinak |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Sprema stanje procesa prije zaustavljanja. Sljedeći `repo up` ga obnavlja. To je glavni tijek na istom stroju. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Snima stanje memorije i diska označenih spremnika i prenosi volumen. Obnova se radi na cilju. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Klonira stanje pokrenutog izvornika u fork. Naredba `repo up` za fork obnavlja ga dok izvornik i dalje radi. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Premješta repozitorij zajedno sa stanjem procesa. |
| `rdc repo up <repo> --skip-checkpoint` | Zanemaruje spremljeno stanje i pokreće spremnike ispočetka. |

`repo up` automatski obnavlja podatke kontrolne točke ako postoje. Obnova poštuje `depends_on` iz compose datoteke: najprije se pokreću baze podataka i postaju ispravne, a zatim se obnavljaju označeni aplikacijski spremnici.

Obnovljeni procesi koji drže adrese izvornika umjesto toga dolaze do vlastitih usluga forka, pa koriste podatke forka, a nikada podatke izvornika.

## Aplikacije koje preživljavaju obnovu

- **TCP veze nakon obnove više ne vrijede.** Nijedan podržani tijek ne čuva uspostavljene veze, pa svaka trajna veza (poolovi veza s bazom, websocketi, redovi čekanja) mora obraditi `ECONNRESET` i ponovno se spojiti.
- Koristite biblioteke za pool veza koje se automatski ponovno spajaju.
- Dodajte zaštitnu mrežu za pogreške zastarjelih socketa koje podižu unutarnji dijelovi biblioteka, primjerice obrađivač `uncaughtException` u Node.js-u.
- Ne dirajte politike ponovnog pokretanja. Njima se upravlja automatski.
- Na druge se usluge spajajte po nazivu usluge, a ne po Docker DNS nazivima.

[Predložak heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) referentna je implementacija.

## Povezano

- [Pravila za Rediacc](/hr/docs/rules-of-rediacc)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Repozitoriji](/hr/docs/repositories)
- [Vodič: migracija uživo](/hr/docs/tutorial-live-migration)
