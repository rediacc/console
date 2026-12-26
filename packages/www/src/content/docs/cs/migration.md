---
title: "Průvodce migrací"
description: "Přesuňte existující projekt se soubory, službami Docker a databázemi do šifrovaného repozitáře Rediacc."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: cs
sourceHash: "4501bb7c04b05623"
---

# Průvodce migrací

Existující projekt, ať už na tradičním serveru, nebo na vývojovém počítači, přesunete do šifrovaného repozitáře v šesti krocích: vytvořit repozitář, nahrát soubory, opravit vlastnictví, přidat Rediaccfile, upravit soubor compose a spustit služby. Potřebujete nainstalované [CLI rdc](/cs/docs/installation) a stroj, který prošel [nastavením stroje](/cs/docs/setup).

Repozitář obsahuje aplikaci a její data. Operační systém zdrojového serveru se nepřesouvá.

## Nejprve zkontrolujte aplikaci

`rdc repo import-check` zkontroluje aplikaci tam, kde dnes běží, a připraví její přesun. Jen čte: na zdroji nic nemění, nic tam neinstaluje a žádný z kroků, které vypíše, nespouští.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Zdrojem je stroj se systémem Linux, který přijímá klíč SSH z konfigurace. Nepotřebuje `rdc machine setup`. Bez `-m` příkaz zkontroluje počítač, na kterém běží, a `--path <dir>` zkontroluje strom zdrojových kódů.

Zpráva začíná jedním řádkem pro každou aplikaci s jejím verdiktem:

| Verdikt | Význam |
|---------|---------|
| ready | Repozitář přijme soubor compose tak, jak je |
| needs changes | Repozitář ho přijme po uvedených změnách |
| needs a container first | Aplikace běží mimo kontejner, nebo její zdrojový kód nemá Dockerfile |
| cannot be moved as it is | Repozitář odmítá nastavení, které aplikace používá, nebo aplikace běží jen ve Windows |
| unknown | Něco se nepodařilo přečíst a zpráva uvádí co |

Aplikace, která je připravená nebo potřebuje změny, dostane také velikost repozitáře, návrh Rediaccfile a příkazy přesunu ve správném pořadí. Zpráva tajné údaje vyjmenuje, ale jejich hodnoty nikdy neukáže. Končí tím, co se nezkontrolovalo. S `-o json` může stejnou zprávu číst AI agent.

Databázi nesmíte kopírovat soubor po souboru, dokud zapisuje. Uvedené kroky aplikaci pro kopírování zastaví a potom ji znovu spustí.

Stroj se systémem Windows zkontrolovat nelze. Příkaz to oznámí a místo toho vypíše kontrolní seznam. S `--path` přečte projekty .NET ve stromu zdrojových kódů a řekne, které z nich mohou běžet v systému Linux.

## 1. Vytvořte repozitář

Velikost zvolte podle projektu a k tomu obrazů Docker a dat kontejnerů.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Zastavený repozitář zvětšíte pomocí `rdc repo resize`, běžící pomocí `rdc repo expand`.

## 2. Nahrajte soubory

Připojte repozitář bez spuštění služeb, zkontrolujte náhled přenosu a pak nahrajte.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Další synchronizace, které musí přesně odpovídat místnímu adresáři, doplňte o `--mirror`, který odstraní vzdálené soubory, jež lokálně neexistují. Nejprve ho spusťte s `--dry-run`. Další volby popisuje stránka [Nástroje](/cs/docs/tools).

## 3. Opravte vlastnictví souborů

Nahrané soubory mají vlastnictví místního uživatele. Soubory repozitáře mají jednoho společného vlastníka, takže VS Code, terminály i nástroje mají stejný přístup. Tento příkaz ho nastaví:

```bash
rdc repo admin ownership my-project
```

Pokud existují kontejnery Docker, příkaz zjistí jejich zapisovatelné datové adresáře a přeskočí je, protože služby jako MariaDB nebo Nextcloud vlastní své soubory pod svými uživateli.

- Spusťte ho po nahrání.
- Spusťte ho znovu po prvním `repo up`, pokud se mají datové adresáře vynechat. Dokud kontejnery neběžely, nic se nevynechává a kontejnery si data při prvním spuštění vytvoří znovu.
- `--uid <uid>` zvolí pro starší soubory jiného vlastníka. U nových repozitářů ponechte výchozí hodnotu.

## 4. Přidejte Rediaccfile

`Rediaccfile` v kořeni projektu určuje, jak se služby spouštějí a zastavují.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Používejte `renet compose --`, příkaz agenta Rediacc na stroji, nikdy `docker compose` ani `sudo docker`. Tento obal přidává síť hostitele, adresy jednotlivých služeb a vyhledávání služeb, na které repozitáře spoléhají, a samotný `docker compose` je při ověření odmítnut. `sudo` navíc zahodí `DOCKER_HOST`, takže kontejnery míří na systémového démona. Podrobnosti o životním cyklu najdete na stránce [Služby](/cs/docs/services).

## 5. Upravte soubor compose

Odstraňte mapování `ports:` a `network_mode` a propojujte služby podle názvu. Podrobnosti a příklad před úpravou a po ní najdete na stránce [Migrace souborů Compose](/cs/docs/migration-compose).

## 6. Spusťte služby

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` připojí repozitář, spustí jeho démona Dockeru a spustí `up()` ze souborů Rediaccfile. Aby se služby spouštěly automaticky po restartu serveru, spusťte `rdc repo admin autostart enable my-project`. Tím se na server uloží klíč, takže repozitář může připojit kdokoli s právy root. Viz [Automatické spouštění při startu](/cs/docs/services-autostart).

## Databáze a závislosti

U projektů s databází, například WordPress s MariaDB nebo API s Redis, nahrajte soubory, spusťte `repo up`, aby si kontejnery vytvořily datové adresáře, a potom proveďte opravu vlastnictví. Databázi, která už obsahuje data, na zdroji před kopírováním souborů zastavte, nebo ji přesuňte jejím vlastním nástrojem pro export. `node_modules` při nahrávání vynechte a závislosti nainstalujte v `up()`.

## Řešení potíží

| Příznak | Náprava |
|---------|-----|
| Po nahrání je přístup odepřen (Permission denied) | Spusťte `rdc repo admin ownership my-project` |
| Po opravě vlastnictví přestal fungovat některý kontejner | Zastavte pomocí `rdc repo down`, odstraňte datový adresář daného kontejneru a spusťte `rdc repo up`; kontejner si ho vytvoří znovu |
| Kontejner se nespustí | Přečtěte `rdc repo logs my-project -c <container>` a ověřte, že služba byla spuštěna přes `renet compose` |

## Související

- [Migrace souborů Compose](/cs/docs/migration-compose)
- [Služby](/cs/docs/services)
- [Pravidla Rediacc](/cs/docs/rules-of-rediacc)
- [Zálohování a obnova](/cs/docs/backup-restore)
