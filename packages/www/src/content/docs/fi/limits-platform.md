---
title: Tuetut järjestelmät ja tarkistuspisteiden rajat
description: Tuetut käyttöjärjestelmät, ydinvaatimukset sekä tarkistuspisteiden ja palautuksen rajoitukset.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: fi
sourceHash: "1915c8ae616f4a08"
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

CRIU:hun perustuvalla live-migraatiolla on nämä rajoitukset:

- **Otetaan käyttöön erikseen.** Tarkistuspiste otetaan vain konteista, joilla on label `rediacc.checkpoint=true`. Tietokannat ja tilattomat palvelut käynnistyvät palautuksessa alusta.
- **Ydin.** Linux 6.1 tai uudempi molemmilla koneilla.
- **Isäntäverkko.** Konteista, joilla on mukautettu verkkokonfiguraatio, ei voi ottaa tarkistuspistettä.
- **Muisti.** Tarkistuspiste on yhtä suuri kuin prosessin käyttämä keskusmuisti. Prosessi, joka pitää välimuistissa 4 Gt, tuottaa 4 Gt:n tarkistuspisteen.
- **TCP-yhteydet.** Aktiivisia yhteyksiä ei säilytetä. Palautettu prosessi näkee suljetut socketit, ja sen on yhdistettävä uudelleen.
- **Live-haarauma samalla koneella.** `rdc repo fork <name> --tag <tag> --checkpoint` ja sen jälkeen `rdc repo up` toimivat, kun emo on käynnissä. Palautetut prosessit ohjataan emon osoitteista haarauman omiin osoitteisiin, ja palautetun TCP-yhteyden ensimmäinen uudelleenkäyttö epäonnistuu silti.

## Aiheeseen liittyvää

- [Vaatimukset](/fi/docs/requirements)
- [Rajat ja kiintiöt](/fi/docs/limits)
