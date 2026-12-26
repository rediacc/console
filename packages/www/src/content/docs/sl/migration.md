---
title: "Vodnik za selitev"
description: "Preselite obstoječi projekt z datotekami, storitvami Docker in podatkovnimi zbirkami v šifriran repozitorij Rediacc."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: sl
sourceHash: "4501bb7c04b05623"
---

# Vodnik za selitev

Obstoječi projekt, naj bo na običajnem strežniku ali razvojnem računalniku, preselite v šifriran repozitorij v šestih korakih: ustvarite repozitorij, naložite datoteke, popravite lastništvo, dodajte Rediaccfile, prilagodite datoteko compose in zaženite storitve. Potrebujete nameščen [rdc CLI](/sl/docs/installation) in stroj, na katerem ste že opravili korake s strani [Nastavitev stroja](/sl/docs/setup).

Repozitorij vsebuje aplikacijo in njene podatke. Operacijski sistem izvornega strežnika se ne preseli.

## Najprej preverite aplikacijo

`rdc repo import-check` preveri aplikacijo tam, kjer teče danes, in pripravi njeno selitev. Samo bere: na izvoru ničesar ne spremeni, tam ničesar ne namesti in ne zažene nobenega koraka, ki ga izpiše.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Izvor je stroj Linux, ki sprejme ključ SSH iz konfiguracije. `rdc machine setup` ne potrebuje. Brez `-m` ukaz preveri računalnik, na katerem teče, `--path <dir>` pa preveri drevo izvorne kode.

Poročilo se začne z eno vrstico za vsako aplikacijo in njeno oceno:

| Ocena | Pomen |
|---------|---------|
| ready | Repozitorij sprejme datoteko compose takšno, kot je |
| needs changes | Repozitorij jo sprejme po navedenih spremembah |
| needs a container first | Aplikacija teče zunaj vsebnika ali njen izvor nima datoteke Dockerfile |
| cannot be moved as it is | Repozitorij zavrne nastavitev, ki jo aplikacija uporablja, ali pa aplikacija teče samo v sistemu Windows |
| unknown | Nečesa ni bilo mogoče prebrati in poročilo pove, česa |

Aplikacija z oceno ready ali needs changes dobi tudi velikost repozitorija, osnutek datoteke Rediaccfile in ukaze selitve po vrstnem redu. Poročilo navede imena skrivnosti in nikoli ne prikaže njihovih vrednosti. Konča se s tem, kar ni bilo preverjeno. Z `-o json` isto poročilo prebere agent UI.

Podatkovne zbirke ne kopirajte datoteko za datoteko, medtem ko zapisuje. Navedeni koraki aplikacijo za čas kopiranja ustavijo in jo nato znova zaženejo.

Stroja Windows ni mogoče pregledati. Ukaz to pove in namesto tega izpiše kontrolni seznam. Z `--path` prebere projekte .NET v drevesu izvorne kode in pove, kateri od njih lahko tečejo v sistemu Linux.

## 1. Ustvarite repozitorij

Velikost določite za projekt ter za slike Docker in podatke vsebnikov.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Ustavljen repozitorij povečate z `rdc repo resize`, delujočega pa z `rdc repo expand`.

## 2. Naložite datoteke

Repozitorij priklopite brez zagona storitev, preverite predogled prenosa, nato naložite datoteke.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Če se mora poznejša sinhronizacija natančno ujemati z lokalno mapo, dodajte `--mirror`, ki izbriše oddaljene datoteke, ki jih lokalno ni. Najprej jo zaženite z `--dry-run`. Več možnosti je na strani [Orodja](/sl/docs/tools).

## 3. Popravite lastništvo datotek

Naložene datoteke obdržijo lastništvo lokalnega uporabnika. Datoteke v repozitoriju imajo enega skupnega lastnika, zato imajo VS Code, terminali in orodja enak dostop. Ta ukaz nastavi skupnega lastnika:

```bash
rdc repo admin ownership my-project
```

Če obstajajo vsebniki Docker, ukaz zazna njihove zapisljive podatkovne mape in jih preskoči, saj so datoteke storitev, kot sta MariaDB ali Nextcloud, v lasti njihovih lastnih uporabnikov.

- Zaženite ga po nalaganju.
- Zaženite ga znova po prvem `repo up`, kadar morajo biti podatkovne mape izključene. Dokler vsebniki še niso tekli, ni izključeno nič, vsebniki pa svoje podatke ob prvem zagonu ustvarijo na novo.
- `--uid <uid>` izbere drugega lastnika za starejše datoteke. Za nove repozitorije obdržite privzetega.

## 4. Dodajte Rediaccfile

`Rediaccfile` v korenski mapi projekta določa, kako se storitve zaženejo in ustavijo.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Uporabite `renet compose --`, ukaz agenta Rediacc na stroju, nikoli `docker compose` ali `sudo docker`. Ovojnica doda omrežje gostitelja, naslove posameznih storitev in odkrivanje storitev, na katere se repozitoriji zanašajo, sam `docker compose` pa je med preverjanjem zavrnjen. `sudo` poleg tega zavrže `DOCKER_HOST`, zato gredo vsebniki k sistemskemu demonu. Podrobnosti življenjskega cikla so na strani [Storitve](/sl/docs/services).

## 5. Prilagodite datoteko compose

Odstranite preslikave `ports:` in `network_mode` ter storitve povežite po imenu. Podrobnosti in primer prej in potem so na strani [Selitev datotek Compose](/sl/docs/migration-compose).

## 6. Zaženite storitve

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` priklopi repozitorij, zažene njegov demon Docker in izvede `up()` iz datotek Rediaccfile. Če želite, da se storitve po ponovnem zagonu strežnika zaženejo samodejno, zaženite `rdc repo admin autostart enable my-project`, ki na strežniku shrani ključ, tako da lahko repozitorij priklopi vsakdo s pravicami root. Glejte [Samodejni zagon ob zagonu stroja](/sl/docs/services-autostart).

## Podatkovne zbirke in odvisnosti

Pri projektih s podatkovno zbirko, kot je WordPress z MariaDB ali API s strežnikom Redis, naložite datoteke, zaženite `repo up`, da vsebniki ustvarijo svoje podatkovne mape, nato zaženite popravek lastništva. Podatkovno zbirko, ki že vsebuje podatke, na izvoru ustavite, preden kopirate njene datoteke, ali pa jo preselite z njenim orodjem za izvoz. `node_modules` pri nalaganju preskočite in odvisnosti namestite v `up()`.

## Odpravljanje težav

| Težava | Rešitev |
|---------|-----|
| Zavrnjeno dovoljenje po nalaganju | Zaženite `rdc repo admin ownership my-project` |
| Vsebnik po popravku lastništva ne deluje več | Ustavite z `rdc repo down`, izbrišite podatkovno mapo tega vsebnika in zaženite `rdc repo up`; vsebnik jo ustvari na novo |
| Vsebnik se ne zažene | Preberite `rdc repo logs my-project -c <container>` in preverite, da se je storitev zagnala prek `renet compose` |

## Povezane strani

- [Selitev datotek Compose](/sl/docs/migration-compose)
- [Storitve](/sl/docs/services)
- [Pravila Rediacc](/sl/docs/rules-of-rediacc)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
