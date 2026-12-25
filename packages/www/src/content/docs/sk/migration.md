---
title: "Návod na migráciu"
description: "Presuňte existujúci projekt aj so súbormi, službami Docker a databázami do šifrovaného repozitára Rediacc."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: sk
sourceHash: "4501bb7c04b05623"
---

# Návod na migráciu

Existujúci projekt, či už na klasickom serveri alebo na vývojárskom počítači, presuniete do šifrovaného repozitára v šiestich krokoch: vytvoríte repozitár, nahráte súbory, opravíte vlastníctvo, pridáte Rediaccfile, upravíte súbor compose a spustíte služby. Potrebujete nainštalované [CLI rdc](/sk/docs/installation) a stroj, na ktorom prebehlo [Nastavenie stroja](/sk/docs/setup).

V repozitári je aplikácia a jej údaje. Operačný systém zdrojového servera sa nepresúva.

## Najprv skontrolujte aplikáciu

`rdc repo import-check` skontroluje aplikáciu tam, kde beží dnes, a pripraví jej presun. Iba číta: na zdroji nič nemení, nič tam neinštaluje a nespúšťa žiadny z krokov, ktoré vypíše.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Zdrojom je stroj so systémom Linux, ktorý prijíma kľúč SSH z konfigurácie. Nepotrebuje `rdc machine setup`. Bez prepínača `-m` príkaz skontroluje počítač, na ktorom beží, a `--path <dir>` skontroluje strom zdrojového kódu.

Správa začína jedným riadkom pre každú aplikáciu a jej verdiktom:

| Verdikt | Význam |
|---------|---------|
| ready | Repozitár prijme súbor compose tak, ako je |
| needs changes | Repozitár ho prijme po uvedených zmenách |
| needs a container first | Aplikácia beží mimo kontajnera alebo jej zdrojový kód nemá Dockerfile |
| cannot be moved as it is | Repozitár odmietne nastavenie, ktoré aplikácia používa, alebo aplikácia beží iba vo Windows |
| unknown | Niečo sa nedalo prečítať a správa uvádza čo |

Aplikácia, ktorá je pripravená alebo potrebuje zmeny, dostane aj veľkosť repozitára, návrh súboru Rediaccfile a príkazy na presun v správnom poradí. Správa uvádza názvy tajomstiev a nikdy nezobrazuje ich hodnoty. Končí zoznamom toho, čo sa neskontrolovalo. S prepínačom `-o json` číta tú istú správu AI agent.

Databáza sa nesmie kopírovať súbor po súbore, kým do nej prebiehajú zápisy. Kroky aplikáciu na čas kopírovania zastavia a potom ju znova spustia.

Stroj s Windows sa skontrolovať nedá. Príkaz to oznámi a namiesto toho vypíše kontrolný zoznam. S prepínačom `--path` prečíta projekty .NET v strome zdrojového kódu a povie, ktoré z nich môžu bežať v systéme Linux.

## 1. Vytvorte repozitár

Veľkosť zvoľte tak, aby sa doň zmestil projekt aj obrazy Docker a údaje kontajnerov.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Zastavený repozitár zväčšíte príkazom `rdc repo resize`, bežiaci príkazom `rdc repo expand`.

## 2. Nahrajte súbory

Pripojte repozitár bez spustenia služieb, pozrite si náhľad prenosu a potom nahrajte.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Ak sa má pri neskoršej synchronizácii vzdialený priečinok presne zhodovať s lokálnym, pridajte `--mirror`. Tento prepínač odstráni vzdialené súbory, ktoré lokálne neexistujú. Najprv ho spustite s `--dry-run`. Ďalšie voľby opisujú [Nástroje](/sk/docs/tools).

## 3. Opravte vlastníctvo súborov

Nahrané súbory majú vlastníka z lokálneho počítača. Súbory repozitára majú jedného spoločného vlastníka, takže VS Code, terminály aj nástroje majú rovnaký prístup. Tento príkaz ho nastaví:

```bash
rdc repo admin ownership my-project
```

Ak existujú kontajnery Docker, príkaz zistí ich priečinky s údajmi na zápis a preskočí ich, pretože služby ako MariaDB alebo Nextcloud vlastnia svoje súbory pod vlastnými používateľmi.

- Spustite ho po nahratí.
- Po prvom `repo up` ho spustite znova, keď sa majú vynechať priečinky s údajmi. Kým kontajnery nebežali, nič sa nevynecháva a kontajnery si pri prvom štarte vytvoria údaje znova.
- `--uid <uid>` vyberie iného vlastníka pre staršie súbory. Pri nových repozitároch ponechajte predvolenú hodnotu.

## 4. Pridajte Rediaccfile

Súbor `Rediaccfile` v koreni projektu určuje, ako sa služby spúšťajú a zastavujú.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Používajte `renet compose --`, príkaz agenta Rediacc na stroji, nikdy `docker compose` ani `sudo docker`. Tento obal pridáva sieť hostiteľa, adresy pre jednotlivé služby a vyhľadávanie služieb, na ktoré sa repozitáre spoliehajú, a samostatný `docker compose` sa pri overovaní odmietne. `sudo` navyše zruší `DOCKER_HOST`, čím sa kontajnery pošlú do systémového démona. Podrobnosti o životnom cykle opisujú [Služby](/sk/docs/services).

## 5. Upravte súbor compose

Odstráňte mapovania `ports:` a `network_mode` a služby prepájajte podľa názvu. Podrobnosti a príklad pred a po opisuje [Migrácia súborov Compose](/sk/docs/migration-compose).

## 6. Spustite služby

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` pripojí repozitár, spustí jeho démona Docker a vykoná `up()` zo súborov Rediaccfile. Ak sa majú služby po reštarte servera spúšťať automaticky, spustite `rdc repo admin autostart enable my-project`. Príkaz uloží na server kľúč, takže repozitár môže pripojiť ktokoľvek s právami root. Pozrite si [Automatické spúšťanie pri štarte](/sk/docs/services-autostart).

## Databázy a závislosti

Pri projektoch s databázou, napríklad WordPress s MariaDB alebo API s Redis, nahrajte súbory, spustite `repo up`, aby si kontajnery vytvorili priečinky s údajmi, a potom spustite opravu vlastníctva. Databázu, ktorá už obsahuje údaje, pred kopírovaním súborov na zdroji zastavte alebo ju presuňte jej vlastným nástrojom na export. `node_modules` pri nahrávaní vynechajte a závislosti nainštalujte vo funkcii `up()`.

## Riešenie problémov

| Príznak | Riešenie |
|---------|-----|
| Po nahratí sa zobrazuje Permission denied | Spustite `rdc repo admin ownership my-project` |
| Kontajner prestal fungovať po oprave vlastníctva | Zastavte príkazom `rdc repo down`, odstráňte priečinok s údajmi tohto kontajnera a spustite `rdc repo up`. Kontajner si ho vytvorí znova |
| Kontajner sa nespustí | Prečítajte si `rdc repo logs my-project -c <container>` a overte, že sa služba spustila cez `renet compose` |

## Súvisiace

- [Migrácia súborov Compose](/sk/docs/migration-compose)
- [Služby](/sk/docs/services)
- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
