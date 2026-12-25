---
title: "Stažení zálohy"
description: "Zkopírujte zašifrovaný obraz repozitáře do místního adresáře nebo na externí disk, uchovávejte jeden soubor pro každý snímek, nebo ho znovu sestavte z úložiště záloh bez stroje."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: cs
sourceHash: "081d4435f059ca03"
---

# Stažení zálohy

`rdc backup download` uchovává kopii zašifrovaného obrazu repozitáře v místním adresáři nebo na externím disku. Kopie je tentýž šifrovaný obsah, jaký leží na stroji, a klíč disku, který ji otevírá, zůstává v konfiguraci. Bezpečně ho uchováte připojením k [úložišti konfigurací](/cs/docs/config-storage). Bez klíče disku obraz nelze otevřít.

## Stažení ze stroje

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Připojte disk. `--to` musí být existující adresář s právem zápisu a nikdy se nevytváří.
2. Spusťte příkaz. Každý běh dočasně vytvoří snímek repozitáře, přenese rozdíly pomocí rsync a porovná sha256 se snímkem na stroji.
3. Obraz najdete jako `<machine>/<name>.<tag>.<time>.img`, vedle něj soubor `.state.json`.

Každý běh zapisuje vlastní soubor, takže dřívější kopie zůstávají. Chcete-li ušetřit přenos i místo, přidejte `--update`: běh pak z nejnovější dřívější kopie pomocí rozdílů rsync vytvoří nový snímek a na cíli stačí místo pro jednu kopii, ne pro dvě. Starší kopie potom už neexistuje a výstup uvádí oba snímky. `--update <file>` vybere jinou kopii. Volné místo se kontroluje předem.

Užitečné přepínače: `--all -m <machine>` zkopíruje všechny grand repozitáře na stroji (`--include-forks` přidá forky), `--bwlimit <rate>` omezí šířku pásma (`100Mbps`, `12.5M`), `--checkpoint` nejprve zmrazí repozitář, `--retries <n>` nastaví počet opakování po chybě sítě (výchozí 3), `--skip-verify` vynechá porovnání sha256 a `--skip-space-check` způsobí, že při možném nedostatku místa příkaz jen varuje a běh neodmítne.

### Přerušené běhy

Stavový soubor zaznamenává `status`, který zůstává `incomplete` (nepoužitelný), dokud není běh ověřen. Po přerušení spusťte znovu stejný příkaz. Přenesou se jen rozdíly a příkaz skončí s kódem 0, jakmile je stav `complete`.

### Požadavky a disky

Přenos potřebuje místně rsync 3.1.3 nebo novější, náhradní přenos přes SFTP neexistuje. Na macOS spusťte `brew install rsync`, protože dodávaný openrsync přenos neumí. Na Windows nainstalujte MSYS2 s rsync, nebo použijte desktopovou aplikaci. FAT32 neudrží soubor větší než 4 GiB a běh je odmítnut. exFAT bez podpory řídkých souborů uloží celou zdánlivou velikost.

## Stažení z úložiště záloh

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` sestaví obraz z úložiště bloků bez účasti jakéhokoli stroje. Přijímá právě jeden název repozitáře a žádný z výše uvedených přepínačů pro stažení ze stroje, protože stahování z úložiště ověřuje každý blok a samo navazuje.

- **Token.** `REDIACC_TOKEN` potřebuje rozsahy `backup:read` a `backup:restore`. Přihlášení z CLI nikdy nezahrnuje `backup:restore`, proto token vytvořte na stránce portálu API tokeny, pro tým, jako vlastník nebo správce organizace.
- **Snímek.** Stahuje se nejnovější snímek uvedeného repozitáře. Fork má vlastní snímky, proto ho uveďte jako `name:tag`. `--at <time|snapshot>` vybere jiný a `--from <storeId>` čte z jednoho pojmenovaného [úložiště](/cs/docs/backup-destinations).
- **Skript.** Když zálohy repozitáře pocházejí ze dvou strojů a `rdc` nepozná, který z nich je myšlen, skript je odmítnut. Stačí stroj jednou uvést jako `mail@<machine>` a stejný příkaz pak funguje každou noc. U stroje, který není v konfiguraci, obsahuje hlášení o odmítnutí kód, který se použije místo jeho názvu.
- **Navázání.** Přerušené stahování ponechá částečnou kopii a stejný příkaz pokračuje.

Obraz se zapíše do `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` je čas snímku v UTC a krátké ID, takže každý snímek má vlastní soubor a jedno stažení nikdy nezmění jiné. Mimo Linux zůstává obraz zašifrovaný a místně ho otevřít nelze, pošlete ho proto na stroj s Linuxem pomocí `rdc backup upload`.

Chcete-li ušetřit přenos i místo, `--update <file>` změní starší obraz ve stejném adresáři na stahovaný snímek. Starší obraz potom už neexistuje a výstup uvádí oba snímky.

## Nahrání kopie zpět

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` pošle stažený obraz na stroj a zaregistruje ho jako nový repozitář. Přenos po přerušení naváže a stroj před umístěním obrazu zkontroluje sha256 a ověří, že jde o platný šifrovaný repozitář. Klíč disku poskytne stavový soubor vedle obrazu, a pokud se ztratil, pojmenujte pomocí `--from-repo <name>` repozitář, který ho poskytne. Další přepínače: `--as <name>` pojmenuje repozitář, `--datastore <name>` vybere datové úložiště, `--up` ho spustí, `--bwlimit` a `--retries` fungují jako u stahování a `--skip-verify` vynechá porovnání sha256.

Nahraný obraz jsou vlastní data zákazníka, která se vracejí. Jeho první licence nikdy nečeká kvůli počtu strojů, ani když se repozitář spustí o několik dní později nebo z jiného počítače se stejnou konfigurací. Pokud účet nezná repozitář, ze kterého byl obraz zkopírován, počítá se licence jako nová práce a `rdc` to před přenosem oznámí. Starší `rdc`, které změní konfiguraci před touto první licencí, údaj o původu zahodí a licence se pak počítá jako nová práce: nejprve aktualizujte každé `rdc`, které konfiguraci používá.

## Zbylé snímky z přenosu

Natvrdo ukončený přenos může po sobě zanechat snímek. Odstraní ho `rdc machine prune <machine>` (`--dry-run` ho nejprve jen vypíše).

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Kopie mezi stroji](/cs/docs/backup-restore-machine-copy)
- [Pročištění](/cs/docs/pruning)
