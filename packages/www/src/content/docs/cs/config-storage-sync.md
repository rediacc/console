---
title: Připojení a synchronizace úložiště konfigurací
description: "Připojte CLI k úložišti konfigurací, i na serveru bez prohlížeče (s tajným klíčem stroje), čtěte offline a obnovujte verze."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: cs
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Připojení a synchronizace

`rdc vault enable` připojí aktivní konfiguraci CLI k šifrovanému úložišti. Po připojení se konfigurace synchronizuje při každém příkazu, čtení funguje offline a staré verze lze obnovit.

## Připojte CLI

1. Přihlaste se pomocí `rdc auth login`.
2. Spusťte `rdc vault enable`. CLI vypíše odkaz a **párovací kód**, například `7KQ2-M9XD-P4RT`.
3. Otevřete odkaz v prohlížeči přihlášeném ke stejnému účtu a zadejte párovací kód z terminálu.
4. Odemkněte odemykacím klíčem.
5. CLI uloží svůj klíč zařízení do klíčenky operačního systému a ohlásí úspěch.

Platnost žádosti vyprší po 10 minutách a Ctrl+C ji zruší. CLI a prohlížeč spolu nikdy nekomunikují přímo, takže to funguje i na serveru bez prohlížeče, ve WSL s prohlížečem ve Windows nebo s telefonem. Podvržený odkaz neprojde porovnáním párovacího kódu a nic se nevydá.

Když je úložiště prázdné, příkaz ho naplní z místní konfigurace a stáhne ji zpět, aby se ověřil celý přenos tam i zpět. Když je kopie na serveru ještě prázdná, například po prvním nastavení v portálu, CLI nabídne, že do ní nahraje místní konfiguraci. Když úložiště už obsah má, příkaz s ním konfiguraci porovná a při skutečném rozporu se přeruší, pokud není zadáno `--force`. `--config-id <id>` připojí existující konfiguraci.

## Stroje bez obsluhy

Server nebo CI runner bez prohlížeče se zaregistruje tajným klíčem stroje.

1. Vytvořte tajný klíč na stránce **Tajné klíče strojů**, dokud je úložiště odemčené. Tajný klíč `RM1-` se zobrazí jen jednou spolu se svým id a je omezen na tým vybraný v portálu.
2. Vytvořte API token s oprávněním `config:enroll` pro stejný tým. Token jiného týmu tajný klíč zaregistrovat nemůže.
3. Zaregistrujte stroj:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Tajný klíč se bere z `REDIACC_MACHINE_SECRET`, jinak ze standardního vstupu, jinak ze skryté výzvy, a nikdy není argumentem příkazového řádku. Tajný klíč stroje jedná jako člen, který ho vytvořil. Jeho odvoláním skončí nové registrace i jeho tokeny.

## Čtení a zápisy offline

- **Čtení funguje offline** ze šifrované mezipaměti, s upozorněním na zastaralost, které uvádí verzi a čas uložené kopie.
- **Zápisy vyžadují server** a bez něj selžou. Když příkaz uspěl, změna je na serveru.
- **Souběžné úpravy** ze dvou strojů se sloučí (stažení, opětovné použití změn a odeslání), takže souběžná úprava jinde se nepřepíše.
- **Místní konfigurace** bez bloku `remote` funguje plně offline.

## Zapečetěná místní mezipaměť

Konfigurace se zapnutým vzdáleným úložištěm je na disku ve výchozím stavu zapečetěná. Každý tajný údaj v souboru mezipaměti je uložen jako šifrovaný text pod náhodným klíčem, který drží klíčenka operačního systému (Secret Service, Keychain, DPAPI nebo klíčenka linuxového jádra). Veřejná pole, například názvy strojů a repozitářů, zůstávají čitelná, takže jejich výpis klíč nepotřebuje.

- **Zapečetění proběhne při příštím zápisu.** Existující vzdálená konfigurace se zapečetí při příštím uložení, včetně obnovení mezipaměti, a její kopie `.bak` se přepíše zapečetěnými bajty. Místní konfigurace se takto nezapečeťuje.
- **Volitelné hlavní heslo.** `rdc config master-password set` přidá ke klíči z klíčenky ještě heslo a `change` a `remove` ho spravují. Heslo se čte z výzvy nebo z `--password-file`, nikdy z hodnoty přepínače.
- **Vypnutí.** `rdc config seal off` nechá konfiguraci nezapečetěnou, `rdc config seal on` ji znovu zapečetí a `rdc config seal status` ukáže stav.
- **Pokud se klíč z klíčenky ztratí**, například po restartu, který vyprázdní klíčenku linuxového jádra, CLI stáhne konfiguraci z úložiště znovu, zapečetí ji novým klíčem a vypíše jedno upozornění. Offline výpisy dál fungují a při čtení tajného údaje vás CLI vyzve ke spuštění `rdc vault refresh`. Uložený API token po ztrátě klíče přečíst nelze, spusťte proto `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` zapečetění vypne.** Klíč by ležel v nešifrované podobě vedle konfigurace, proto zápisy pokračují nezapečetěné s upozorněním a `rdc config seal on` selže.
- **Vypnutí úložiště** pomocí `rdc vault disable` nebo `--local` konfiguraci odpečetí a odstraní záznam z klíčenky.

## Co se synchronizuje

Synchronizuje se všechno v konfiguraci, kromě těchto polí vázaných na zařízení: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` a `account.e2ePublicKey`.

## Verze a obnovení

Server uchovává posledních 50 verzí každé konfigurace.

```bash
rdc vault versions
rdc vault restore <version>
```

Obnovení publikuje starý obsah jako novou verzi nad tou současnou a každé zařízení ji dostane při dalším stažení. `rdc vault status` ukáže připojení a `rdc vault disable` ho ukončí.

## Související

- [Úložiště konfigurací](/cs/docs/config-storage)
- [Klíče a obnova](/cs/docs/config-storage-keys)
- [Struktura konfigurace](/cs/docs/architecture-config)
