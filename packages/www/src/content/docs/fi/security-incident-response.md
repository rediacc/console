---
title: "Tietoturvapoikkeamien käsittely"
description: "Miten Rediacc käsittelee omat tietoturvapoikkeamansa: vaiheittaiset ilmoitukset asiakkaille, GDPR:n 33 artiklan 3 kohdan tiedot, CRA-ilmoituspolku ja asiakkaiden saamat tiedot."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: fi
sourceHash: "5872c4e2491707fc"
---

Tällä sivulla kerrotaan, mitä tapahtuu, kun Rediaccilla itsellään on tietoturvapoikkeama, esimerkiksi sen omat järjestelmät on murrettu tai sen tuotteissa on aktiivisesti hyväksikäytetty haavoittuvuus. Asiakkaan omien säilöjen sisällä tapahtuvat poikkeamat asiakas tutkii ja ilmoittaa itse, ja Rediacc tarjoaa todisteiden keräämiseen tarvittavat työkalut ([Poikkeamiin reagointi](/fi/docs/incident-response)). Ulkopuolisten tekemät haavoittuvuusilmoitukset käsitellään [ilmoittamiskäytännön](/fi/docs/security-disclosure-policy) mukaan.

## Vaiheet

Jokaisella poikkeamalla on määräaika, joka alkaa kulua, kun Rediacc saa siitä tiedon. Tietoja julkaistaan vaiheittain, koska kokonaiskuva on harvoin selvillä ensimmäisenä päivänä ja GDPR:n 33 artiklan 4 kohta sallii tietojen toimittamisen vaiheittain.

| Vaihe | Määräaika | Sisältö |
|---|---|---|
| Ennakkovaroitus | 24 tunnin kuluessa | Mitä tähän mennessä tiedetään ja epäilläänkö pahantahtoisia tekoja |
| Ilmoitus | 72 tunnin kuluessa | Poikkeaman luonne, alustava arvio ja toteutetut toimenpiteet |
| Loppuraportti | Kuukauden kuluessa ilmoituksesta; aktiivisesti hyväksikäytetyn haavoittuvuuden tapauksessa 14 päivän kuluessa siitä, kun korjaava tai lieventävä toimenpide on saatavilla | Yksityiskohtainen kuvaus, perussyy sekä toteutetut ja käynnissä olevat toimenpiteet |

## 33 artiklan 3 kohdan tiedot

Jokaisessa vaiheessa annetaan GDPR:n 33 artiklan 3 kohdan neljä tietoa:

1. Tietoturvaloukkauksen luonne sekä rekisteröityjen ja tietueiden ryhmät ja arvioidut lukumäärät.
2. Yhteyspisteen nimi ja yhteystiedot.
3. Todennäköiset seuraukset.
4. Toteutetut tai ehdotetut toimenpiteet, mukaan lukien toimet haittavaikutusten vähentämiseksi.

Arvo, jota ei vielä tiedetä, merkitään sellaiseksi ja ilmoitetaan päivämäärä, johon mennessä se selviää.

## Mitä asiakkaat saavat

Kun poikkeama vaikuttaa organisaatioon:

- Jokainen vaihe saapuu portaalin tiedotteena ja sähköpostina omistajille, ylläpitäjille ja tietoturvayhteyshenkilölle. Ilmoitusasetukset eivät koske näitä, koska kyse on tietoturvaviestinnästä.
- Portaalin ilmoituspalkista on linkki poikkeaman sivulle, jossa näkyvät kaikki julkaistut vaiheet.
- Jokaisesta vaiheesta on saatavilla STIX 2.1 -paketti, jossa on vaarantumisen tunnusmerkit tietoturvatyökaluja varten.

Organisaatio, johon poikkeama ei vaikuta, ei saa mitään. Omistajat ja ylläpitäjät määrittävät tietoturvayhteyshenkilön portaalissa.

## Viranomaisilmoitukset

- **GDPR.** Kun Rediacc on henkilötietojen käsittelijä, vaiheittainen ilmoitus toimittaa tiedon rekisterinpitäjälle ilman aiheetonta viivytystä (33 artiklan 2 kohta), ja rekisterinpitäjä päättää ilmoittamisesta omalle viranomaiselleen. Kun Rediacc on rekisterinpitäjä, se ilmoittaa toimivaltaiselle valvontaviranomaiselle mahdollisuuksien mukaan 72 tunnin kuluessa (33 artiklan 1 kohta).
- **Kyberkestävyyssäädös (Cyber Resilience Act).** Asetuksen (EU) 2024/2847 14 artikla edellyttää 11. syyskuuta 2026 alkaen, että valmistaja ilmoittaa aktiivisesti hyväksikäytetystä haavoittuvuudesta tai vakavasta poikkeamasta nimetylle CSIRT-toimijalle ja ENISAlle yhteisen raportointialustan kautta samoissa 24 tunnin, 72 tunnin ja loppuraportin vaiheissa. Yksi poikkeamatietue tuottaa sekä asiakasilmoituksen että viranomaisilmoituksen.

## Epäillystä poikkeamasta ilmoittaminen

Kuka tahansa, joka epäilee Rediaccia koskevaa poikkeamaa, myös asiakas, joka havaitsee odottamatonta toimintaa jossakin Rediaccin osassa, voi kirjoittaa osoitteeseen [security@rediacc.com](mailto:security@rediacc.com).

## Aiheeseen liittyvää

- [Haavoittuvuuksien ilmoittamiskäytäntö](/fi/docs/security-disclosure-policy)
- [Poikkeamiin reagointi](/fi/docs/incident-response)
- [Poikkeamaraportit](/fi/docs/incident-reports)
