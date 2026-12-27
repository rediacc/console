---
title: "Turvallisuusmalli: agentit ja käytäntö"
description: "Mihin agentin valtuutus ja MCP-etäpalvelimen URL pääsevät, kuinka kauan ne ovat voimassa ja miten organisaation ja tiimin käytäntö rajaa niitä."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: fi
sourceHash: "73d9be2487ac4e27"
sourceCommit: "17af20ad47fc4a104938625f3d37a9f462b7c00f"
---

# Turvallisuusmalli: agentit ja käytäntö

Tekoälyagentti yhdistää Rediacciin MCP-etäpalvelimen URL-osoitteen kautta. Tällä sivulla kerrotaan, mihin osoite pääsee ja mikä käytäntö rajaa sitä. Laajempi malli on kuvattu sivulla [Turvallisuusmalli](/fi/docs/security-model).

## Agentit ja MCP-etäpalvelin

![MCP-etäpalvelimen kulku](/img/security-remote-mcp-flow.svg)

Agentin valtuutus on MCP-etäpalvelimen URL-osoitteen takana oleva avaimen haltija. Se avaa yhden konfiguraation tai vain ne koneet ja säilöt, jotka valtuutus nimeää. Valtuutus, joka nimeää koneita mutta ei yhtään säilöä, ulottuu näillä koneilla oleviin säilöihin. Se ei koskaan kanna organisaation avainta. Agentti lukee enintään sen, mitä sitä käyttävä ihminen lukee. Rediaccin ylläpitämä komentopalvelu voi pitää avatut osat työmuistissaan kutsujen välillä, kunnes valtuutus päättyy ([lisätiedot](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Voimassaolo.** URL on voimassa oletuksena 7 päivää ja enintään 30 päivää, minkä jälkeen se vanhenee tai se perutaan. Vanhentunutta valtuutusta käyttävä asiakasohjelma ohjataan valtuuttamaan uudelleen.
- **Laajuus.** Valtuutus ulottuu yhteen konfiguraatioon yhdellä alueella (eu, us tai asia). Toiselle alueelle esitetty URL hylätään ja oikea alue nimetään, eikä sitä koskaan välitetä eteenpäin. On-premise-asennuksissa on vain yksi alue.
- **Hyväksyntä.** Agentti toimii vain, kun sekä ihmisen antama lupa että käytännön yläraja sallivat sen. Jotkin vaiheet odottavat ihmisen hyväksyntää, ja muut vaiheet voidaan suorittaa kysymättä.
- **Rajat.** Agentti ei voi muokata käytäntöä, lukea salaisuuksien arvoja eikä laajentaa omaa valtuutustaan.
- **Vaikutusalue.** Pelkkä URL-osoite ei avaa mitään. Vuotanut tunnistetieto toimii kyseisenä käyttäjänä sen yhdellä konfiguraatiolla, kunnes valtuutus vanhenee tai perutaan. Peru valtuutus tiliportaalissa.

Työkalujen tuloste päätyy sille mallin tarjoajalle, jonka käyttäjä on yhdistänyt, eikä Rediacc valitse sitä. Katso [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety).

### On-premise

On-premise-asennuksissa polulla ei ole yhtään Rediaccin ylläpitämää osaa. Ylläpidetyn palvelun rajan tilalla on pääsy isäntäkoneelle, ja työkalukutsut ajetaan asiakkaan omassa komentopalvelussa.

## Käytäntö

![Käytännön yläraja](/img/security-policy-ceiling.svg)

Agentti toimii vain, kun sekä ihmisen antama lupa että organisaation ja tiimin käytäntöjen leikkaus sallivat sen.

Käytäntö on erillinen sinetöity tietue. Palvelin ei voi lukea sitä, ja uudelleen toistettu tai vaihdettu tietue ei läpäise eheystarkistusta.

- **Kuka kirjoittaa sen.** Vain organisaation omistaja tai ylläpitäjä kirjoittaa organisaation käytännön. Tiimin ylläpitäjä, organisaation omistaja tai ylläpitäjä kirjoittaa kyseisen tiimin käytännön.
- **Miten.** Kirjoittaminen vaatii 2FA:n, korotetun istunnon ja hyväksynnän.
- **Kuka lukee sen.** Jokainen jäsen ja jokainen heitä palveleva komentopalvelu.
- **Lukot.** Organisaation lukitsema asetus ohitetaan tiimin käytännössä.
- **Ei käytäntöä.** Konfiguraatio, jossa ei ole käytäntötietuetta, käyttää roolikohtaista oletusta: omistajat ja ylläpitäjät saavat toimia, jäsenet eivät.

## Aiheeseen liittyvää

- [Turvallisuusmalli](/fi/docs/security-model)
- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
- [Turvallisuusmalli: konsoli, koneet ja selain](/fi/docs/security-model-console)
