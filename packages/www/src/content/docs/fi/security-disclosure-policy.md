---
title: "Haavoittuvuuksien ilmoittamiskäytäntö"
description: "Miten Rediaccin tietoturvahaavoittuvuudesta ilmoitetaan: soveltamisala, turvasatama, ilmoittamistapa ja odotettavat vasteajat."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: fi
sourceHash: "4ffe6edec047bdfd"
---

Rediacc ottaa mielellään vastaan ilmoituksia tuotteidensa ja palvelujensa tietoturvahaavoittuvuuksista. Tässä käytännössä kerrotaan, mitä soveltamisalaan kuuluu, miten ilmoitus tehdään ja mitä ilmoittaja voi odottaa. Koneluettava yhteystietotiedosto on osoitteessa `/.well-known/security.txt` (RFC 9116).

## Soveltamisala

Soveltamisalaan kuuluvat:

- `rdc`-CLI ja palvelimella toimiva Rediacc-agentti.
- Tilipalvelin, sen verkkoportaali ja sen API.
- Rediaccin verkkosivustot verkkotunnuksissa `rediacc.com` ja `rediacc.cloud`.
- Julkaisujen tuotokset: binääritiedostot, konttien levykuvat ja asennusohjelmat.

Soveltamisalaan eivät kuulu:

- Löydökset, jotka edellyttävät fyysistä pääsyä koneelle tai päätelaitetta, joka on jo ilmoittajan hallinnassa.
- Liikenteen määrään perustuva palvelunestohyökkäys, roskaposti ja henkilöstön sosiaalinen manipulointi.
- Automaattisten skannerien raportit, joissa vaikutusta ei ole osoitettu.
- Haavoittuvuudet kolmannen osapuolen ohjelmistoissa, joita Rediacc jakaa muuttamattomina. Ne ilmoitetaan alkuperäiselle projektille, ja kopio on tervetullut tänne.

## Ilmoittaminen

Lähetä ilmoitus osoitteeseen [security@rediacc.com](mailto:security@rediacc.com), mahdollisuuksien mukaan englanniksi, ja liitä mukaan:

1. Kyseinen tuote ja versio tai URL.
2. Vaiheet ongelman toistamiseksi tai toimiva esimerkki (proof of concept).
3. Odotettu vaikutus.
4. Tieto siitä, onko ongelma jo julkinen tai hyväksikäytetty.
5. Yhteysosoite ja tieto siitä, haluatko maininnan.

Älä liitä ilmoitukseen todellisia asiakastietoja: vähäisin mahdollinen näyttö pääsystä riittää.

## Turvasatama

Rediacc ei ryhdy oikeudellisiin toimiin eikä tue niitä vilpittömässä mielessä toimivaa ilmoittajaa vastaan. Tämä tarkoittaa, että ilmoittaja:

- Testaa vain omia tilejään, koneitaan ja tietojaan tai Rediaccin omistamia kohteita.
- Lopettaa, kun ongelma on osoitettu, eikä lue, muuta, kopioi tai poista muiden tietoja.
- Ei heikennä palvelua muille käyttäjille.
- Ilmoittaa viipymättä ja pitää yksityiskohdat salassa julkistuspäivään asti.

Näiden rajojen sisällä tehtyä työtä pidetään luvallisena, ja Rediacc kertoo tämän kolmannelle osapuolelle, joka sitä kysyy.

## Vasteajat

| Vaihe | Tavoite |
|---|---|
| Vastaanoton vahvistus | 2 työpäivää |
| Ensimmäinen arvio ja vakavuusaste | 5 työpäivää |
| Tilannetiedot, kun asia on avoinna | Vähintään 14 päivän välein |
| Korjaus tai lieventävä toimi, kriittinen ongelma | 14 päivää arviosta |
| Korjaus tai lieventävä toimi, muut vahvistetut ongelmat | 90 päivää arviosta |

Jos ilmoituksen käsittely vaatii enemmän aikaa, ilmoittaja saa selityksen ja uuden päivämäärän.

## Koordinoitu julkistaminen

Yksityiskohdat julkaistaan korjauksen yhteydessä, yleensä 90 päivän kuluessa ensimmäisestä arviosta. Ilmoittaja, joka toivoo julkaisua aiemmin tai myöhemmin, ehdottaa päivämäärää, ja osapuolet sopivat siitä. Haavoittuvuus, jota jo käytetään hyväksi todellisissa hyökkäyksissä, käsitellään tietoturvapoikkeamana ([Tietoturvapoikkeamien käsittely](/fi/docs/security-incident-response)).

## Maininta

Vahvistetusta ilmoituksesta mainitaan julkaisutiedoissa tai tietoturvatiedotteessa ilmoittajan valitsemalla nimellä tai nimimerkillä. Rediaccilla ei ole rahapalkkioita maksavaa palkkio-ohjelmaa.

## Aiheeseen liittyvää

- [Tietoturvapoikkeamien käsittely](/fi/docs/security-incident-response)
- [Tilin turvallisuus ja API](/fi/docs/account-security)
