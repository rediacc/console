---
title: "Riešenie problémov: distribúcie"
description: "Opravte zamietnutia SELinux a AppArmor, chyby správcu balíčkov a chýbajúci modul jadra na podporovaných serverových operačných systémoch."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: sk
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Riešenie problémov: distribúcie

Podporované serverové operačné systémy sú Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 a Oracle Linux 10 ([Požiadavky](/sk/docs/requirements)). Líšia sa bezpečnostnou politikou a správcom balíčkov. Väčšina inštalácií funguje bez úprav, nasledujúce prípady sú výnimky.

## Zamietnutia SELinux

Na Fedora 43 a Oracle Linux 10 beží SELinux v režime enforcing. Nastavenie neinštaluje žiadnu vlastnú politiku. Ak nastavenie zlyhá na zamietnutom prístupe, nájdite zamietnutia v auditnom zázname systému:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Ak zamietnutie uvádza cestu k súboru, SELinux nevypínajte, ale obnovte označenie cesty pomocou `restorecon -v /path`. Ak chcete dočasne overiť, či je príčinou SELinux, spustite `sudo setenforce 0` a keď nové označenie funguje, spustite `sudo setenforce 1`.

## Zamietnutia AppArmor

Na Ubuntu 24.04 a openSUSE Leap 16.0 beží AppArmor. Keď je kontajner zablokovaný, vyhľadajte zamietnutie:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Služba, ktorú profil blokuje, môže vo svojom súbore compose uviesť `security_opt: [apparmor=unconfined]`. Potom beží bez tejto ochrany, preto to urobte len tam, kde nič iné nepomôže. Pozrite si stránku [Pravidlá Rediacc](/sk/docs/rules-of-rediacc).

## Chyby správcu balíčkov

| Operačný systém | Chyba | Riešenie |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Cache krátko mešká. Po približne 15 sekundách zopakujte `apt-get update` |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Zastarané metadáta repozitára balíčkov. Spustite `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Raz spustite `sudo zypper refresh rediacc` |

## Chýba modul jadra

Na RHEL 10, Rocky Linux 10 a AlmaLinux 10 sa `rdc machine setup` zastaví so správou, ktorá obsahuje `failed to load` a `module`. Chýba modul jadra, ktorý Rediacc potrebuje pre svoje úložisko.

Štandardné jadro RHEL 10 sa dodáva bez tohto modulu. Je to rozhodnutie distribúcie, nie chyba Rediacc. Použite Oracle Linux 10: jeho predvolený Unbreakable Enterprise Kernel tento modul obsahuje. Pozrite si stránku [Požiadavky](/sk/docs/requirements).

## Súvisiace

- [Riešenie problémov](/sk/docs/troubleshooting)
- [Požiadavky](/sk/docs/requirements)
