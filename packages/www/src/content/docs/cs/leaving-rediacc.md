---
title: "Odchod od Rediacc"
description: "Vezměte si každou aplikaci, její data, klíče i konfiguraci a provozujte ji s běžným nástrojem Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: cs
sourceHash: "631e4f2935303e6f"
---

# Odchod od Rediacc

Tento postup přesune aplikaci na server se systémem Linux, na kterém Rediacc neběží. Aplikace mezitím na svých strojích běží dál. Kroky 1 a 2 proveďte před koncem placeného tarifu. Platí pro repozitáře Docker ve výchozím místním úložišti, ne pro repozitáře Kubernetes ani Ceph. Snímky ve vlastním bucketu zákazníka lze číst jen s otevřeným účtem Rediacc, proto je nejprve stáhněte.

- Nový server potřebuje Docker s Compose a `cryptsetup`. Obraz na něj přeneste na externím disku, nebo ho zkopírujte pomocí `rsync --sparse`.
- Na disku musí být místo pro obraz, který může mít až plnou velikost repozitáře. Nový server potřebuje místo i pro rozbalené soubory.
- Příkazy používají tag `latest` a konfiguraci `rediacc`. Jiný tag nahradí `latest` v ukazatelích a názvech souborů. Pro jinou konfiguraci přidejte `--config <name>`; její soubor je `<name>.json`.

## 1. Uložte konfiguraci a klíče

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` stáhne nejnovější konfiguraci a ponechá ji v tomto zařízení. Pokud konfigurace nikdy nebyla v [úložišti konfigurací](/cs/docs/config-storage), tento příkaz vynechte.
2. Zkopírujte `~/.config/rediacc/rediacc.json` na bezpečné místo. Obsahuje v otevřeném textu klíče SSH, klíč disku každého repozitáře a uložené tajné údaje.
3. Další dva příkazy vypíšou klíč disku jednoho repozitáře, tedy pole `credential`, a jeho tajné údaje. Obojí uložte do správce hesel. Příkazy potřebují interaktivní terminál.
4. Pokud používáte hlavní heslo, tajné údaje v souboru zůstávají zašifrované a příkazy výše se na heslo zeptají. `rdc config master-password remove` převede soubor na otevřený text.

## 2. Zkopírujte aplikaci a její data

Aplikace je zastavená jen po dobu kopírování jejího obrazu.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Aplikaci znovu spustíte posledním příkazem výše, `rdc repo up my-app`. Kopie je `server-1/my-app.latest.<time>.img` na disku a změny provedené po jejím vytvoření v ní nejsou. Při konečném přesunu spusťte znovu první dva příkazy a aplikaci nechte zastavenou. Každé spuštění zapíše vlastní soubor. S `--update` se pošlou jen rozdíly a nová kopie nahradí starší.

Pro starší stavy stáhněte také hostované zálohy. Identifikátory vypíše `rdc backup manifests -o json`, každý se svým repozitářem a strojem:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Každý snímek dostane vlastní soubor `my-app.latest.<snapshot>.img`, takže se vejdou všechny do jedné složky. Token a volby popisuje stránka [Stažení zálohy](/cs/docs/backup-download).

## 3. Otevřete kopii bez Rediacc

Obraz je standardní šifrovaný linuxový disk. Na libovolném serveru se systémem Linux a nástrojem `cryptsetup` otevřete nejnovější soubor a zadejte klíč disku z kroku 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` zachová vlastníky souborů, které databáze potřebují. Obraz stažený s `--store` leží přímo ve složce zadané v `--to`, bez složky stroje.

## 4. Spusťte ji s běžným nástrojem Docker

Nejprve upravte soubor compose:

1. Přidejte `ports:` každé službě, která musí být dostupná. Dříve to za vás dělala proxy Rediacc.
2. Nahraďte proměnné, které nastavuje Rediacc, například `SERVICE_IP`, `DB_IP` a další názvy `<SERVICE>_IP` a `REDIACC_*`. Pro připojení použijte název služby a pro naslouchání `0.0.0.0`.
3. Každou proměnnou `REDIACC_SECRET_<KEY>` a v sekci `secrets:` každou cestu k souboru, kterou poskytuje Rediacc, nahraďte vlastním souborem aplikace: `.env` nebo souborem s tajným údajem.
4. Přesuňte pojmenované svazky. Jejich data jsou v `.rediacc/docker/data/volumes/<volume>/_data`.
5. Ručně spusťte to, co dělá `up()` v Rediaccfile před spuštěním kontejnerů.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Před spuštěním si přečtěte výstup `docker compose config`. Upozorní na každou proměnnou, která není nastavená. Compose se přesto spustí a použije prázdnou hodnotu, a to i u zapomenutého tajného údaje.

Názvy služeb mezi kontejnery dál fungují. Potom nasměrujte doménu na nový server a pro HTTPS použijte libovolnou reverzní proxy.

## Co se stane po skončení tarifu

| Co | Po skončení |
|---|---|
| Běžící aplikace | Běží dál a lze je restartovat. Viz [Co která operace potřebuje](/cs/docs/subscription-licensing-operations) |
| Prodlužování licencí | Pokračuje, ať je strojů jakýkoli počet |
| Hostované zálohy | Nové nevznikají. Obnovení a stažení fungují 30 dní, pak se zálohy odstraní. E-mailem přijdou připomínky |
| Zálohy ve vlastním bucketu zákazníka | Soubory v bucketu zůstávají, ale přečíst je umí jen otevřený účet Rediacc. Stáhněte je jako v kroku 2 s `--from <store-id>` |
| Uzavřený účet | Vlastník ho může 30 dní obnovit. Potom se účet a jeho data odstraní, včetně úložiště konfigurací |
