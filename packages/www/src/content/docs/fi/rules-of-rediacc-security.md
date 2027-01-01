---
title: "Tietoturvasäännöt"
description: "Rediacc-säilöjen salaus-, tunnistetieto-, hiekkalaatikko- ja isäntäkoneen tietoturvakäytännöt."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: fi
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Tietoturvasäännöt

Säilöt on salattu levossa ja eristetty toisistaan. Muutama seuraus vaikuttaa siihen, miten sovellukset ja ylläpitäjät toimivat, ja ne on koottu tähän.

## Salaus ja tunnistetiedot

- **Salaus on pakollinen** tavallisissa säilöissä, ja jokaisella säilöllä on oma avaimensa.
- **Tunnistetiedot ovat CLI:n konfiguraatiossa**, oletuskonfiguraatiossa `~/.config/rediacc/rediacc.json`. Konfiguraation menettäminen tarkoittaa pääsyn menettämistä salattuihin taltioihin, joten varmuuskopioi se.
- **Älä koskaan vie tunnistetietoja versionhallintaan.** Käytä `env_file`-tiedostoa, säilökohtaisia salaisuuksia (katso [Säilön salaisuudet](/fi/docs/repositories-secrets)) ja `up()`-funktiossa luotuja salaisuuksia.
- **Eristys.** Jokaisen säilön Docker-daemon, verkko ja tallennustila ovat erillään koneen kaikista muista säilöistä.

## Hiekkalaatikko

Tekoälyagentit toimivat oletuksena vain haaraumissa. Jokaisella säilöllä on oma SSH-avain, ja jokainen yhteys on hiekkalaatikossa: muita säilöjä ei voi lukea, kotihakemistoon kirjoittaminen on säilökohtaista, ja ydin valvoo rajaa.

`sudo` epäonnistuu hiekkalaatikossa virheellä `no new privileges flag is set`. Tämä on tarkoituksellista: hiekkalaatikko kieltää oikeuksien korottamisen, ja säilön omistajalla on jo säilön sisällä kaikki tarvittavat oikeudet. Aja pääkäyttäjän oikeuksia vaativat isäntäkoneen työt hiekkalaatikon ulkopuolella tai Rediaccfile-tiedoston `up()`-funktiosta, joka otetaan käyttöön komennolla `rdc repo up`.

## Isäntäkoneen tietoturvakäytännöt

`rdc machine setup` ei asenna omaa SELinux-käytäntöä eikä AppArmor-profiilia. Kontit toimivat isäntäkoneen oletuskäytännön alaisina kaikissa tuetuissa käyttöjärjestelmissä. Jos isäntäkone tarvitsee tiukemman rajoituksen konttikerroksessa, konfiguroi se ennen käyttöönottoa.

| Käyttöjärjestelmä | Oletuskäytäntö |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor ja Dockerin vakiokonttiprofiili |
| Fedora 43, Oracle Linux 10 | SELinux enforcing-tilassa, vakiokonttikonteksti, ei ylimääräistä käytäntöä |
| Debian 13 | AppArmor saatavilla, mutta sitä ei pakoteta kaikissa suojausalueissa (domain); Docker-profiili on silti käytössä |

Palvelu poistuu AppArmor-profiilin piiristä vain, kun sen compose-tiedostossa on `security_opt: [apparmor=unconfined]`. Jos koneen käyttöönotto epäonnistuu SELinux-estojen takia, katso [Vianmääritys](/fi/docs/troubleshooting).

## Aiheeseen liittyvää

- [Rediaccin säännöt](/fi/docs/rules-of-rediacc)
- [Vaatimukset](/fi/docs/requirements)
- [Turvallisuusmalli](/fi/docs/security-model)
