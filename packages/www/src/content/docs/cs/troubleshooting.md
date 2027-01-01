---
title: "Řešení potíží"
description: "Řešení častých potíží se SSH, nastavením stroje, repozitáři, službami, Dockerem a terminálem a postup, jak kontaktovat podporu."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: cs
sourceHash: "872f870150eec9b2"
---

# Řešení potíží

Většina potíží se projeví na jednom z několika míst: ve spojení SSH, při nastavení stroje, ve službách repozitáře nebo v jeho démonovi Dockeru. Začněte příkazem `rdc doctor`, který zkontroluje CLI, agenta Rediacc, Docker a aktivní konfiguraci a skončí s kódem `0`, `1` (varování) nebo `2` (chyby).

## Spojení SSH selhává

1. Otestujte spojení pomocí `rdc term connect server-1 -c "hostname"`. V jednom kroku ověří DNS, port SSH a ověření klíčem.
2. Zkontrolujte adresu, uživatele a port pomocí `rdc machine list`.
3. Připojte se ručně pomocí `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, abyste odlišili problém CLI od problému sítě.
4. Obnovte hostitelské klíče pomocí `rdc machine scan-keys server-1`.

## Hostitelský klíč nesouhlasí

Po přeinstalaci serveru nebo změně klíčů SSH se objeví „host key verification failed“. Stáhněte nové klíče, čímž se aktualizuje konfigurace:

```bash
rdc machine scan-keys server-1
```

## Nastavení stroje selhává

- Uživatel SSH potřebuje `sudo` bez hesla.
- Server potřebuje volné místo na disku.
- Spusťte nastavení znovu s `--debug`, výstup pak bude podrobnější: `rdc machine setup server-1 --debug`.

Příčiny specifické pro distribuci (SELinux, AppArmor, správci balíčků, chybějící modul jádra) najdete na stránce [Řešení potíží: distribuce](/cs/docs/troubleshooting-distributions).

## Vytvoření repozitáře selhává

- Ověřte, že nastavení stroje doběhlo až do konce. Teprve pak existuje datové úložiště.
- Zkontrolujte volné místo na disku.
- Pokud agent Rediacc chybí, spusťte nastavení stroje znovu a agent se nainstaluje.

## Služby se nespustí

1. Zkontrolujte, že Rediaccfile je platný Bash.
2. Zkontrolujte, že volá `renet compose --`, a ne `docker compose` ([Služby](/cs/docs/services)).
3. Zkontrolujte, že lze stáhnout obrazy, například pomocí `renet compose -- pull` v `up()`.
4. Přečtěte logy kontejnerů:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permission denied

- Operace s repozitáři běží na serveru přes `sudo`, takže uživatel SSH musí mít právo ho používat.
- Zkontrolujte oprávnění adresáře datového úložiště.

## Potíže s Dockerem

Kontejnery v Dockeru hostitele místo v Dockeru repozitáře, chybějící síť uvnitř `docker run` a démona, který selhává po aktualizaci agenta Rediacc, popisuje stránka [Řešení potíží: Docker](/cs/docs/troubleshooting-docker).

## Chyby oprávnění ve VS Code

Chyba jako `scp: ... Permission denied` při `rdc vscode connect` pochází ze souborů, které zanechala relace na starší verzi agenta Rediacc. Současné verze při připojení vlastnictví opraví. Pokud chyba trvá, [restartujte démona repozitáře](/cs/docs/troubleshooting-docker) a připojte se znovu.

## Terminál se neotevře

- Spouštějte příkazy přímo pomocí `rdc term connect server-1 -c "ls -la"`.
- Přidáním `--external` vynutíte samostatné okno terminálu.
- V Linuxu nainstalujte `gnome-terminal`, `xterm` nebo jiný emulátor terminálu.

## Kontakt na podporu

Pokud tyto postupy nepomohou, stránka Podpora v portálu (`/account/support`) slouží k odeslání zprávy týmu Rediacc. Odpověď lze čekat do 48 hodin.

1. Spusťte `rdc doctor` a uschovejte si jeho výstup.
2. Vyberte předmět: Obecný dotaz, Technická podpora, Partnerství, Obnova po havárii nebo Jiné.
3. Popište problém včetně příkazu, textu chyby a dotčeného stroje.
4. Zvolte **Odeslat zprávu**.

## Související

- [Monitoring](/cs/docs/monitoring)
- [Řešení potíží: Docker](/cs/docs/troubleshooting-docker)
- [Služby](/cs/docs/services)
- [Požadavky](/cs/docs/requirements)
