---
title: "Vianmääritys: jakelut"
description: "Korjaa SELinuxin ja AppArmorin estot, paketinhallinnan virheet ja puuttuva ydinmoduuli tuetuissa palvelinkäyttöjärjestelmissä."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: fi
sourceHash: "e515b837e4077ee5"
---

# Vianmääritys: jakelut

Tuetut palvelinkäyttöjärjestelmät ovat Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 ja Oracle Linux 10 ([Vaatimukset](/fi/docs/requirements)). Ne eroavat tietoturvakäytännöiltään ja paketinhallinnaltaan. Useimmat asennukset toimivat sellaisinaan; alla olevat tapaukset kattavat poikkeukset.

## SELinuxin estot

Fedora 43 ja Oracle Linux 10 käyttävät SELinuxia pakottavassa tilassa (enforcing). Käyttöönotto ei asenna omaa käytäntöä. Jos käyttöönotto epäonnistuu käytön estoihin, etsi ne auditointilokista:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Jos estossa mainitaan tiedostopolku, merkitse se uudelleen komennolla `restorecon -v /path` sen sijaan, että poistaisit SELinuxin käytöstä. Jos haluat tilapäisesti varmistaa, johtuuko ongelma SELinuxista, aja `sudo setenforce 0` ja sitten `sudo setenforce 1`, kun uudelleenmerkintä pitää.

## AppArmorin estot

Ubuntu 24.04 ja openSUSE Leap 16.0 käyttävät AppArmoria. Kun kontti estetään, etsi eston tiedot:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Tunnettu tapaus ovat tarkistuspisteet ja palautus: kontit, joilla on label `rediacc.checkpoint=true`, ajetaan automaattisesti ilman rajoituksia (unconfined). Muita profiilimäärityksiä ei tarvita. Katso [Rediaccin säännöt](/fi/docs/rules-of-rediacc).

## Paketinhallinnan virheet

| Käyttöjärjestelmä | Virhe | Korjaus |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Välimuisti on hetken jäljessä. Aja `apt-get update` uudelleen noin 15 sekunnin kuluttua |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Pakettivaraston metatiedot ovat vanhentuneet. Aja `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Aja `sudo zypper refresh rediacc` kerran |

## Ytimen moduuli puuttuu

RHEL 10:ssä, Rocky Linux 10:ssä ja AlmaLinux 10:ssä `rdc machine setup` pysähtyy viestiin, joka sisältää tekstit `failed to load` ja `module`. Ytimen moduuli, jonka Rediacc tarvitsee tallennustilaansa varten, puuttuu.

RHEL 10:n vakioytimestä puuttuu tämä moduuli. Se on jakelun päätös eikä Rediaccin vika. Käytä sen sijaan Oracle Linux 10:tä: sen oletuksena käyttämä Unbreakable Enterprise Kernel sisältää moduulin. Katso [Vaatimukset](/fi/docs/requirements).

## Aiheeseen liittyvää

- [Vianmääritys](/fi/docs/troubleshooting)
- [Vaatimukset](/fi/docs/requirements)
