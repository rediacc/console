---
title: Tuetut järjestelmät ja tarkistuspisteiden rajat
description: "Tuetut käyttöjärjestelmät ja ydinvaatimukset."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: fi
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Tuetut järjestelmät ja tarkistuspisteiden rajat

Etäkoneissa on oltava jokin alla olevista CI:ssä testatuista järjestelmistä ja ydin **6.1 tai uudempi**. Käyttöönotto hylkää vanhemmat ytimet selkeällä virheellä. Luettelo vastaa sivua [Vaatimukset](/fi/docs/requirements).

## Tuetut käyttöjärjestelmät

| Käyttöjärjestelmä | Vähimmäisversio | Oletusydin |
|---|---|---|
| Ubuntu | 24.04 LTS (suositus) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Ydin 6.1 tuo tallennustilaan parannuksia, joilla on merkitystä suurissa tietovarastoissa, ja se vaaditaan säilöt toisistaan erottavaan verkon eristykseen. Rocky Linux 10:tä ja RHEL 10:tä ei tueta, koska niiden vakioytimestä puuttuu Rediaccin tarvitsema tallennusmoduuli. Oracle Linux 10 toimii, koska sen Unbreakable Enterprise Kernel sisältää moduulin.

Kaikki viisi järjestelmää tarjoavat Rediaccin tarvitsemat ytimen ominaisuudet, myös cgroups v2:n. Landlock vaaditaan: Rediacc kieltäytyy säilöavainta käyttävistä komentotulkeista ja siirroista, jos hiekkalaatikon tarkistus ei ilmoita sitä käytettävissä olevaksi. Neljässä järjestelmässä Landlock on oletuksena käytössä. Oracle Linux 10:ssä se on lisättävä käynnistyksen `lsm=`-luetteloon. Katso [Vaatimukset](/fi/docs/requirements).

## Tarkistuspisteiden ja palautuksen rajat

Valitsinta `--checkpoint` ei hyväksytä tässä versiossa. Sovellus käynnistyy levyltään. Sivulla [Live-migraation säännöt](/fi/docs/rules-of-rediacc-criu) kerrotaan, mitä tämä tarkoittaa sovellukselle.

## Aiheeseen liittyvää

- [Vaatimukset](/fi/docs/requirements)
- [Rajat ja kiintiöt](/fi/docs/limits)
