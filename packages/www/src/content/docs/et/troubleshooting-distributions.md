---
title: "Probleemide lahendamine: distributsioonid"
description: "Paranda SELinuxi ja AppArmori keelud, paketihalduri vead ning puuduv tuumamoodul toetatud serveri operatsioonisüsteemides."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: et
sourceHash: "e515b837e4077ee5"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Probleemide lahendamine: distributsioonid

Toetatud serveri operatsioonisüsteemid on Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 ja Oracle Linux 10 ([Nõuded](/et/docs/requirements)). Need erinevad turvapoliitika ja paketihalduri poolest. Enamik seadistusi töötab muutmata kujul, allpool on erandid.

## SELinuxi keelud

Fedora 43 ja Oracle Linux 10 käitavad SELinuxi jõustavas režiimis. Seadistus ei paigalda kohandatud poliitikat. Kui seadistus ebaõnnestub ligipääsukeeldude tõttu, leia need auditilogist:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Kui keeld nimetab failitee, märgista see uuesti käsuga `restorecon -v /path`, selle asemel et SELinux keelata. SELinuxi ajutiseks välistamiseks või kinnitamiseks käivita `sudo setenforce 0` ja seejärel `sudo setenforce 1`, kui ümbermärgistus peab.

## AppArmori keelud

Ubuntu 24.04 ja openSUSE Leap 16.0 käitavad AppArmorit. Kui konteiner on blokeeritud, otsi keeldu:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Teadaolev juhtum on kontrollpunkt ja taastamine: sildiga `rediacc.checkpoint=true` konteinerid töötavad automaatselt piiranguteta. Muud profiili seadistust pole vaja. Vaata [Rediacci reeglid](/et/docs/rules-of-rediacc).

## Paketihalduri vead

| OS | Viga | Parandus |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Vahemälu on korraks maas. Korda `apt-get update` umbes 15 sekundi pärast |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Aegunud hoidla metaandmed. Käivita `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Käivita üks kord `sudo zypper refresh rediacc` |

## Kerneli moodul puudub

Süsteemides RHEL 10, Rocky Linux 10 ja AlmaLinux 10 peatub `rdc machine setup` teatega, mis sisaldab `failed to load` ja `module`. Puudub kerneli moodul, mida Rediacc vajab oma salvestusruumi jaoks.

RHEL 10 tavaline tuum tarnitakse ilma selle moodulita, mis on distributsiooni otsus, mitte Rediacci viga. Kasuta selle asemel Oracle Linux 10: selle vaiketuum Unbreakable Enterprise Kernel sisaldab seda. Vaata [Nõuded](/et/docs/requirements).

## Seotud

- [Probleemide lahendamine](/et/docs/troubleshooting)
- [Nõuded](/et/docs/requirements)
