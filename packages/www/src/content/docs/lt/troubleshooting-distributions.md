---
title: "Trikčių šalinimas: distribucijos"
description: "Išspręskite SELinux ir AppArmor draudimus, paketų tvarkytuvės klaidas ir trūkstamo branduolio modulio problemą palaikomose serverių operacinėse sistemose."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: lt
sourceHash: "e515b837e4077ee5"
---

# Trikčių šalinimas: distribucijos

Palaikomos serverių operacinės sistemos yra Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 ir Oracle Linux 10 ([Reikalavimai](/lt/docs/requirements)). Jos skiriasi saugumo politika ir paketų tvarkytuve. Dauguma sąrankų veikia be pakeitimų; toliau aprašytos išimtys.

## SELinux draudimai

Fedora 43 ir Oracle Linux 10 sistemose SELinux veikia priverstiniu (enforcing) režimu. Sąranka neįdiegia jokios savos politikos. Jei sąranka nepavyksta dėl prieigos draudimų, raskite juos audito žurnale:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Jei draudime nurodytas failo kelias, neišjunkite SELinux, o iš naujo priskirkite failo žymą su `restorecon -v /path`. Norėdami laikinai patikrinti, ar kalta SELinux, įvykdykite `sudo setenforce 0`, o kai naujos žymos veikia, `sudo setenforce 1`.

## AppArmor draudimai

Ubuntu 24.04 ir openSUSE Leap 16.0 sistemose veikia AppArmor. Kai konteineris blokuojamas, ieškokite draudimo:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Žinomas atvejis yra kontroliniai taškai ir atkūrimas iš jų: konteineriai su žyma `rediacc.checkpoint=true` automatiškai veikia be apribojimų (unconfined). Kito profilių konfigūravimo nereikia. Žr. [Rediacc taisyklės](/lt/docs/rules-of-rediacc).

## Paketų tvarkytuvės klaidos

| OS | Klaida | Sprendimas |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Podėlis trumpam atsilieka. Maždaug po 15 sekundžių pakartokite `apt-get update` |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Pasenę paketų saugyklos metaduomenys. Įvykdykite `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Vieną kartą įvykdykite `sudo zypper refresh rediacc` |

## Trūksta branduolio modulio

RHEL 10, Rocky Linux 10 ir AlmaLinux 10 sistemose `rdc machine setup` sustoja su pranešimu, kuriame yra `failed to load` ir `module`. Trūksta branduolio modulio, kurio Rediacc reikia savo duomenų saugyklai.

Standartinis RHEL 10 branduolys pateikiamas be šio modulio; tai distribucijos sprendimas, o ne Rediacc klaida. Vietoj jos naudokite Oracle Linux 10: jos numatytasis Unbreakable Enterprise Kernel šį modulį turi. Žr. [Reikalavimai](/lt/docs/requirements).

## Susiję puslapiai

- [Trikčių šalinimas](/lt/docs/troubleshooting)
- [Reikalavimai](/lt/docs/requirements)
