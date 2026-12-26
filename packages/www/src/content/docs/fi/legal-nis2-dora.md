---
title: "NIS2 ja DORA"
description: "Miten Rediacc vastaa EU:n NIS2-kyberturvallisuusdirektiivin ja digitaalista häiriönsietokykyä koskevan DORA-asetuksen vaatimuksiin."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: fi
sourceHash: "a0e6498565264559"
---

NIS2 ja DORA asettavat kyberturvallisuutta ja toiminnan häiriönsietokykyä koskevia vaatimuksia kriittisille toimialoille ja EU:n finanssialalle. Rediacc tarjoaa teknisiä hallintakeinoja ja näyttöä poikkeamista. Keskeiseksi toimijaksi luokittelu, riskinarvioinnit ja viranomaisilmoitukset jäävät organisaatiolle.

## NIS2

[Direktiivi (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) koskee "keskeisiä" ja "tärkeitä" toimijoita.

| Vaatimus | Rediaccin ominaisuus |
|-------------|--------------------|
| Riskienhallinta (21 artikla) | Säilökohtainen salaus levossa, säilökohtainen eristys, pääsy koneille vain SSH:lla, auditointiloki. |
| Poikkeamien käsittely (21 artiklan 2 kohdan b alakohta) | Maksullisissa paketeissa säilökohtaiset liikennetietueet säilökohtaisesti valitulla tasolla sekä tutkinnan aikajana. Liikennetietueet näyttävät määrän ja kohteen, eivät sisältöä. |
| Toiminnan jatkuvuus (21 artiklan 2 kohdan c alakohta) | `rdc repo push` ja `rdc repo pull` salattuihin varmuuskopiointikohteisiin sekä haaraumat edelliseen tilaan palaamista varten. |
| Toimitusketju (21 artiklan 2 kohdan d alakohta) | Säilöjen data pysyy asiakkaan koneilla, lukuun ottamatta Rediaccin ylläpitämiä varmuuskopioita ja sitä, mitä [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat. Rediaccin ylläpitämät varmuuskopiot tallennetaan salattuina Cloudflarelle, joka on yhdysvaltalainen yritys. Rediaccin tilipalvelu on edelleen toimittaja, ellei asiakas ylläpidä sitä itse. Rediacc AI:ta käytettäessä Anthropic on ketjussa vielä yksi toimittaja. |
| Verkon turvallisuus (21 artiklan 2 kohdan e alakohta) | Yksi Docker-daemon ja verkko säilöä kohti. |
| Salaus (21 artiklan 2 kohdan h alakohta) | Jokainen säilö salataan levossa omalla avaimellaan. Konfiguraatiovarasto salataan asiakaspäässä. |
| Pääsynhallinta (21 artiklan 2 kohdan i alakohta) | SSH-avaimet, käyttöalueilla rajatut ja IP-osoitteeseen sidotut API-tunnukset, valinnainen kaksivaiheinen todennus. |
| Poikkeamien raportointi (23 artikla) | Poikkeaman ilmoittaminen käynnistää 24 tunnin ja 72 tunnin määräajat. Loppuraportin kuukauden määräaika lasketaan viranomaiselle tehdystä poikkeamailmoituksesta. |

### Poikkeamien raportointi

Kun poikkeama ilmoitetaan järjestelmään, tietoon tulon hetki tallennetaan ja siitä lasketaan kolme määräaikaa: 24 tuntia ennakkovaroitukselle, 72 tuntia poikkeamailmoitukselle ja yksi kalenterikuukausi ilmoituksen jälkeen loppuraportille. Jokainen vaihe valmistellaan allekirjoitettuna raporttina PDF-, JSON- ja STIX 2.1 -muodossa, ja mukana on taulukko, joka näyttää, mitä direktiivin kohtaa kukin kenttä vastaa.

Se, onko poikkeama merkittävä ja mitä CSIRT-yksikölle tai toimivaltaiselle viranomaiselle lähetetään, on asiakkaan arvioitava ja ilmoitettava itse. Katso [Poikkeamiin reagointi](/fi/docs/incident-response) ja [Poikkeamaraportit](/fi/docs/incident-reports).

## DORA

[Asetus (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) koskee pankkeja, vakuutusyhtiöitä, sijoituspalveluyrityksiä ja kryptovarapalvelun tarjoajia.

| Vaatimus | Rediaccin ominaisuus |
|-------------|--------------------|
| TVT-riskienhallinta (6 artikla) | Salaus, eristys, auditointiloki ja varmuuskopiointi teknisten hallintakeinojen kerroksena. |
| Suojaaminen (9 artikla) | Säilökohtainen salaus levossa, säilökohtainen eristys, pääsy vain SSH:lla. |
| Havaitseminen (10 artikla) | Poikkeavuuksien tunnistimet antavat tietoturvailmoituksen, kun liikenne poikkeaa säilön opitusta vertailutasosta. Ne eivät todista tietomurtoa, ja ne kattavat vain säilöt, joissa liikennetietojen keräys on käytössä maksullisessa paketissa. Auditointiloki tukee käyttäjä- ja tiimikohtaista tarkastelua. |
| Reagointi ja toipuminen (11 artikla) | Haaraumat edelliseen tilaan palaamiseen ja toipumisen testaamiseen sekä varmuuskopiointi useaan kohteeseen. |
| Kolmansiin osapuoliin liittyvä TVT-riski (28–30 artikla) | Säilöjen data pysyy laitoksen omassa infrastruktuurissa, lukuun ottamatta Rediaccin ylläpitämiä varmuuskopioita ja sitä, mitä Rediaccin ylläpitämä komentopalvelu ja tekoälychat lukevat. Rediaccin ylläpitämät varmuuskopiot tallennetaan salattuina Cloudflarelle, joka on yhdysvaltalainen yritys. Rediaccin tilipalvelun käyttö on silti ehkä rekisteröitävä TVT-palveluksi. |
| Häiriönsietokyvyn testaus (24–27 artikla) | Testaa haaraumalla tuotannon sijaan. |

### Testaus haaraumalla

1. Haarauta tuotantosäilö komennolla `rdc repo fork`.
2. Aja testit haaraumassa.
3. Poista haarauma komennolla `rdc repo delete name:tag`.

Haarauma on samalla koneella oleva kopio, jossa on tuotantodataa, joten pääsynhallinta ja mahdollinen datan puhdistus koskevat sitä samoin kuin tuotantoa.

## Aiheeseen liittyvää

- [Vaatimustenmukaisuuden yleiskatsaus](/fi/docs/legal-overview)
- [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations)
- [Tietoturvapoikkeamien käsittely](/fi/docs/security-incident-response)
