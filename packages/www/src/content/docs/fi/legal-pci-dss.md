---
title: "PCI DSS -vaatimustenmukaisuus"
description: "Miten Rediaccin salaus, säilökohtainen eristys ja auditointiloki vastaavat PCI DSS -vaatimuksia."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: fi
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 koskee jokaista organisaatiota, joka säilyttää, käsittelee tai siirtää kortinhaltijoiden tietoja. Viite: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc on infrastruktuurityökalu eikä PCI-sertifioitu palvelu. Sen säilöeristys ja salaus voivat rajata niitä järjestelmiä, joissa kortinhaltijoiden tietoja on. Rajaus, näyttö ja arviointi ovat edelleen organisaation ja sen arvioijan työtä.

## Vaatimusten vastaavuus

| Vaatimus | Rediaccin ominaisuus |
|-------------|--------------------|
| Req 1, verkon suojauskontrollit | Jokainen säilö toimii omassa Docker-daemonissaan ja verkossaan, eivätkä eri säilöjen kontit ole yhteydessä toisiinsa. |
| Req 2, turvalliset konfiguraatiot | Rediaccfile-elinkaarikoukut tekevät konfiguraatiosta toistettavan. Salauksen tunnistetiedot ovat satunnaisia. |
| Req 3, tallennettujen tilitietojen suojaaminen | Jokainen säilö on salattu levossa omalla avaimellaan. |
| Req 4, tietojen suojaaminen siirron aikana | Etätoiminnot kulkevat SSH:n kautta, ja varmuuskopiot siirtävät salattuja taltioita. |
| Req 6, turvallinen kehitys | Haarauma antaa testiympäristön ilman yhteyttä tuotantoon. Haaraumassa on silti tuotantotietoja, joten puhdista ne tai käsittele haaraumaa rajaukseen kuuluvana. |
| Req 7, pääsyn rajaaminen | Pääsy yhteen säilöön ei anna pääsyä toiseen. SSH-avaintodennus. |
| Req 8, tunnistaminen ja todentaminen | SSH-avaimet, laajuudeltaan rajatut IP-sidotut API-tunnukset, valinnainen kaksivaiheinen todennus. |
| Req 9, fyysinen pääsy | Asiakas hallitsee koneita. Salattuja taltioita ei voi lukea ilman tunnistetietoja. |
| Req 10, lokitus ja valvonta | Auditointiloki kirjaa todennuksen, API-tunnukset, konfiguraatiovaraston, lisensoinnin ja konetoiminnot, sitä voi suodattaa käyttäjän, tiimin, tyypin ja päivämäärän mukaan, ja siinä on JSON-vienti. |
| Req 12.8, kolmannen osapuolen palveluntarjoajat | Rediacc ei käsittele säilöjen tietoja, lukuun ottamatta ylläpitämiään varmuuskopioita, jotka se säilyttää salattuina, ja sitä, mitä [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat, kun organisaatio käyttää niitä. |

## Verkon segmentointi

Eristys on jokaisen säilön oletus, ei ylläpidettävä palomuurisäännöstö. Maksuja käsittelevällä säilöllä on oma Docker-daemon ja verkko, erillään saman koneen muista sovelluksista.

Arvioija päättää, täyttääkö tämä segmentointi vaatimuksen Req 1 tietyssä kortinhaltijoiden tietoympäristössä. Isäntätason kontrollit, koneen oma palomuuri ja pääsy koneelle ovat säilön rajan ulkopuolella.

## Rajaus

Itse ylläpidettävä ratkaisu voi pienentää rajausta näin:

- Yksikään pilvipalveluntarjoaja ei ole Rediaccin kautta kulkevassa kortinhaltijoiden tietovirrassa.
- Salauksen tunnistetietoja säilytetään asiakkaan konfiguraatiossa.
- Asiakas vastaa fyysisestä turvallisuudesta.

Rediaccin tilipalvelu käsittelee tili- ja lisensointitietoja, ei säilöjen sisältöä. Älä laita kortinhaltijoiden tietoja konfiguraatiovaraston merkintöihin, säilöjen nimiin tai tunnisteisiin.

## Aiheeseen liittyvää

- [Vaatimustenmukaisuuden yleiskatsaus](/fi/docs/legal-overview)
- [Arkkitehtuuri](/fi/docs/architecture)
- [Tilin turvallisuus ja API](/fi/docs/account-security)
