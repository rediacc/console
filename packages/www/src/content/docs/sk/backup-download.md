---
title: "Stiahnutie zálohy"
description: "Skopírujte šifrovaný obraz repozitára do lokálneho priečinka alebo na externý disk, uchovajte jeden súbor na každú snímku alebo ho bez stroja zostavte z úložiska záloh."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: sk
sourceHash: "081d4435f059ca03"
---

# Stiahnutie zálohy

`rdc backup download` uchová kópiu šifrovaného obrazu repozitára v lokálnom priečinku alebo na externom disku. Kópia obsahuje ten istý šifrovaný text, aký je na stroji, a kľúč disku, ktorý ju otvára, zostáva v konfigurácii. Preto ho najbezpečnejšie uchováte, keď konfiguráciu zapíšete do [úložiska konfigurácií](/sk/docs/config-storage). Bez kľúča disku sa obraz nedá otvoriť.

## Stiahnutie zo stroja

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Pripojte disk. `--to` musí byť existujúci priečinok s právom zápisu a nikdy sa nevytvára.
2. Spustite príkaz. Každý beh dočasne vytvorí snímku repozitára, pošle rozdiely cez rsync a porovná sha256 so snímkou na stroji.
3. Obraz nájdete v `<machine>/<name>.<tag>.<time>.img` a vedľa neho súbor `.state.json`.

Každý beh zapíše vlastný súbor, takže staršie kópie zostávajú. Ak chcete ušetriť prenos aj miesto, pridajte `--update`: beh potom rozdielovým prenosom rsync zmení najnovšiu z doterajších kópií na novú snímku a v cieli treba miesto na jednu kópiu, nie na dve. Staršia kópia potom už neexistuje a výstup uvedie obe snímky. `--update <file>` vyberie inú kópiu. Najprv sa skontroluje voľné miesto.

Užitočné prepínače: `--all -m <machine>` skopíruje každý hlavný (grand) repozitár na stroji (`--include-forks` pridá forky), `--bwlimit <rate>` obmedzí šírku pásma (`100Mbps`, `12.5M`), `--checkpoint` najprv zmrazí repozitár, `--retries <n>` nastaví počet opakovaní po výpadku siete (predvolene 3), `--skip-verify` preskočí porovnanie sha256 a `--skip-space-check` pri možnom nedostatku miesta iba upozorní namiesto odmietnutia.

### Prerušené behy

Stavový súbor zaznamenáva `status`, ktorý zostáva `incomplete` (nepoužiteľné), kým sa beh neoverí. Po prerušení spustite ten istý príkaz znova. Pošlú sa iba rozdiely a príkaz skončí s kódom 0, keď je stav `complete`.

### Požiadavky a disky

Prenos potrebuje na vašom počítači rsync 3.1.3 alebo novší, náhradné riešenie cez SFTP neexistuje. Na macOS spustite `brew install rsync`, pretože priložený openrsync to nedokáže. Na Windows nainštalujte MSYS2 s rsync alebo použite desktopovú aplikáciu. FAT32 neudrží súbor väčší ako 4 GiB a beh sa odmietne. exFAT bez podpory riedkych súborov uloží celú zdanlivú veľkosť.

## Stiahnutie z úložiska záloh

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` zostaví obraz z úložiska blokov bez účasti stroja. Prijíma presne jeden názov repozitára a žiadny z vyššie uvedených prepínačov na sťahovanie zo stroja, pretože načítanie z úložiska overuje každý blok a samo pokračuje po prerušení.

- **Token.** `REDIACC_TOKEN` potrebuje oprávnenia `backup:read` a `backup:restore`. Prihlásenie cez CLI nikdy neobsahuje `backup:restore`, preto token vytvorte na stránke Tokeny v portáli, pre tím, ako vlastník alebo správca organizácie.
- **Snímka.** Stiahne sa najnovšia snímka uvedeného repozitára. Fork má vlastné snímky, preto ho uveďte ako `name:tag`. `--at <time|snapshot>` vyberie inú a `--from <storeId>` číta z jedného pomenovaného [úložiska](/sk/docs/backup-destinations).
- **Skript.** Ak zálohy repozitára pochádzajú z dvoch strojov a `rdc` nevie určiť, ktorý máte na mysli, príkaz zo skriptu sa odmietne. Uveďte stroj raz, ako `mail@<machine>`, a ten istý príkaz bude fungovať každú noc. Pri stroji, ktorý nie je v konfigurácii, odmietnutie vypíše kód, ktorý použijete namiesto jeho názvu.
- **Pokračovanie.** Po prerušenom načítaní zostane čiastočná kópia a ten istý príkaz pokračuje.

Obraz sa zapíše do `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` je čas snímky v UTC a krátke ID, takže každá snímka má vlastný súbor a jedno stiahnutie nikdy nezmení iné. Mimo Linuxu zostáva zašifrovaný a lokálne sa nedá otvoriť, preto ho pošlite na stroj s Linux cez `rdc backup upload`.

Ak chcete ušetriť prenos aj miesto, `--update <file>` zmení starší obraz v tom istom priečinku na stiahnutú snímku. Starší obraz potom už neexistuje a výstup uvedie obe snímky.

## Nahratie kópie späť

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` pošle stiahnutý obraz na stroj a zaregistruje ho ako nový repozitár. Prenos po prerušení pokračuje a stroj pred uložením skontroluje sha256 a potvrdí, že obraz je platný šifrovaný repozitár. Kľúč disku dodá stavový súbor vedľa obrazu, a ak sa stratil, `--from-repo <name>` určí repozitár, ktorý ho dodá. Ďalšie prepínače: `--as <name>` pomenuje repozitár, `--datastore <name>` vyberie dátové úložisko, `--up` ho spustí, `--bwlimit` a `--retries` fungujú ako pri sťahovaní a `--skip-verify` preskočí porovnanie sha256.

Nahratý obraz obsahuje vlastné údaje zákazníka, ktoré sa vracajú späť. Jeho prvá licencia nikdy nečaká pre počet strojov, ani keď sa repozitár spustí o niekoľko dní neskôr alebo z iného počítača s rovnakou konfiguráciou. Ak účet nepozná repozitár, z ktorého bol obraz skopírovaný, licencia sa počíta ako nová práca a `rdc` to oznámi ešte pred prenosom. Staršie `rdc`, ktoré zmení konfiguráciu pred touto prvou licenciou, údaj o pôvode zahodí a licencia sa potom počíta ako nová práca: najprv aktualizujte každé `rdc`, ktoré konfiguráciu používa.

## Zastarané prenosové snímky

Natvrdo ukončený prenos môže za sebou zanechať snímku. `rdc machine prune <machine>` ju odstráni (`--dry-run` ju najprv vypíše).

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Kópie medzi strojmi](/sk/docs/backup-restore-machine-copy)
- [Prečisťovanie](/sk/docs/pruning)
