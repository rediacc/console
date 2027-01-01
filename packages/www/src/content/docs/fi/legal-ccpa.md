---
title: "CCPA-vaatimustenmukaisuus"
description: "Miten Rediaccin itse ylläpidettävä malli vastaa Kalifornian kuluttajien tietosuojalain (CCPA) vaatimuksiin kuluttajatietojen suojaamisesta."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: fi
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) on osavaltion laki, joka antaa Kalifornian kuluttajille oikeuksia henkilötietoihinsa, muun muassa oikeuden tietää, mitä tietoja kerätään, oikeuden poistaa ne ja oikeuden kieltää niiden myynti.

Viite: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Kuluttajan oikeuksien vastaavuus

CCPA keskittyy henkilötietoihin liittyviin kuluttajan oikeuksiin. Rediacc on itse ylläpidettävä työkalu, joka otetaan käyttöön omassa infrastruktuurissasi, ei kolmannen osapuolen palvelu, joka kerää tai myy kuluttajatietoja. Alla oleva taulukko näyttää, miten Rediacc tukee organisaatiosi vaatimustenmukaisuutta kunkin CCPA-oikeuden osalta.

| CCPA-oikeus | Vaatimus | Rediaccin ominaisuus |
|-----------|-------------|-------------------|
| Oikeus tietää (1798.100) | Kerättyjen tietojen luokkien ja käyttötarkoitusten ilmoittaminen | Auditointilokit seuraavat kaikkia tietoihin kohdistuvia toimintoja. Itse ylläpidettävä: organisaatiosi näkee täysin, mitä tietoja kussakin säilössä on. |
| Oikeus poistaa (1798.105) | Kuluttajan henkilötietojen poistaminen pyynnöstä | `rdc repo delete` pysäyttää sovelluksen ja poistaa sen salatun taltion aikaisintaan 7 päivän kuluttua. Jos se halutaan hävittää ilman tätä odotusta, ihminen lisää päätteellä valitsimen `--now`. Haarauma poistetaan heti. Kohdassa [Poistaminen](/fi/docs/legal-gdpr#erasure) nimetään kopiot, jotka säilyvät, kunnes ne hoidetaan. |
| Oikeus kieltää (1798.120) | Henkilötietoja ei myydä eikä jaeta | Säilön tiedot pysyvät asiakkaan palvelimilla. Rediacc saa ne vain salattuina varmuuskopioina, jos asiakas käyttää Rediaccin varmuuskopiotilaa, sekä siltä osin kuin Rediaccin ylläpitämä komentopalvelu ja tekoälychat lukevat niitä, jos asiakas käyttää näitä palveluja. Rediacc ei myy henkilötietoja. Konfiguraatiovarasto salataan asiakaspäässä, joten sen palvelin ei voi lukea sitä. |
| Tietoturva (1798.150) | Kohtuullisten turvatoimien toteuttaminen | Säilökohtainen AES-256-salaus levossa, verkkoeristys, pääsy vain SSH:lla, eristetyt Docker-daemonit, auditointiloki. Konfiguraatiovarasto salataan asiakaspäässä. |

## Palveluntarjoajan asema

Rediaccilla ei ole pääsyä asiakkaan säilöissä oleviin kuluttajatietoihin, lukuun ottamatta sitä, mitä [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat, kun asiakas käyttää niitä. Asiakkaan IT-tiimi käyttää Rediaccia asiakkaan omassa infrastruktuurissa. Rediacc yrityksenä saa kyllä tilitiedot, lisenssitiedot ja telemetrian, kuten [tietosuojaselosteessa](/fi/privacy-policy) kerrotaan, sekä salatut konfiguraatiot ja varmuuskopiot, jos asiakas käyttää sen ylläpitämää tallennustilaa. Tästä seuraa:

- Ilman Rediaccin ylläpitämää komentopalvelua ja tekoälychattia Rediacc ei käsittele asiakkaan koneilla olevaa säilöjen dataa
- Rediaccin ylläpitämiin palveluihin, kuten konfiguraatio- ja varmuuskopiotallennukseen, komentopalveluun ja tekoälychattiin, sovelletaan [tietojenkäsittelysopimusta](/fi/data-processing-agreement)
- CCPA-velvoitteesi koskevat organisaatiosi ja kuluttajiesi välistä suhdetta

## Tietoinventaario

Jokainen Rediacc-säilö on erillinen, salattu tietoyksikkö, jolla on yksilöllinen GUID. Voit kartoittaa tarkasti, mitä tietoja on missäkin:

- `rdc machine status <machine> --repositories` luettelee kaikki koneen säilöt kokoineen ja liitostiloineen
- Jokainen säilö on eristetty tiedostojärjestelmän, verkon ja konttien tasolla
- Haaraumien suhteet pysyvät tallessa, joten voit tunnistaa kaikki tietojoukon kopiot

CCPA edellyttää tietojen kartoitusta. Rediaccin säilömalli tarjoaa sen: yksi GUID tietojoukkoa kohti, lueteltavissa konekohtaisesti, ja haaraumien polveutuminen on tallessa.
