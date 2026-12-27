---
title: MCP-etäpalvelin
description: "Yhdistä claude.ai asentamatta tietokoneelle mitään: MCP-etäpalvelin, kirjautuminen, mitä valtuutus sallii, tunnusten voimassaoloajat, alueet ja rajat."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: fi
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Yhdistä claude.ai tai vastaava tekoälysovellus näin: luo portaalissa valtuutus, anna sovellukselle sen URL-osoite ja kirjaudu sisään. Tietokoneelle ei tarvitse asentaa mitään. MCP-etäpalvelimen avulla agentti tavoittaa yhden konfiguraation ilman, että `rdc` on asennettu agentin koneelle. Jokainen agentti yhdistää valtuutuksen URL-osoitteeseen `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Valtuutus nimeää yhden konfiguraation, vanhenemisajan ja laajuuden: vain luku -asetuksen, sallittujen työkalujen luettelon sekä koneiden ja säilöjen nimimallit. Työkalukutsut ajetaan organisaation suorittajalla. Rediaccin ylläpitämä suorittaja avaa työmuistiinsa valtuutuksen koneet ja säilöt salaisuuksineen sekä konfiguraation SSH-avaimen ja asetukset. Se voi pitää ne auki kutsujen välillä, kunnes valtuutus päättyy ([lisätiedot](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Yhdistä agentti

1. Luo tiliportaalissa konfiguraatiolle valtuutus ja kopioi sen URL-osoite.
2. Lisää URL-osoite MCP-asiakasohjelmaan.
3. Kirjaudu sisään, kun asiakasohjelma pyytää (OAuth), tai lähetä valtuutuksen agentille tarkoitettu bearer-tunnus.

Molemmat tunnistetietojen muodot yksilöivät valtuutuksen. URL-osoitteessa oleva valtuutuksen tunniste vain nimeää sen.

| Muoto | Käyttö | Lähetetään muodossa |
|---|---|---|
| OAuth-käyttötunnus | Vuorovaikutteiset asiakasohjelmat, kuten claude.ai | `Authorization: Bearer <token>` |
| Agentin bearer `rmcp_<grantId>.<secret>` | Ilman käyttöliittymää toimivat agentit | `Authorization: Bearer` tai `x-api-key` |

Kyselymerkkijonossa oleva tunnistetieto hylätään koodilla 400. OAuth-tunnus, joka puuttuu, on vanhentunut tai on myönnetty toiselle valtuutukselle, saa vastauksen 401 ja `WWW-Authenticate`-otsakkeen, joka osoittaa valtuutuksen suojatun resurssin dokumenttiin. Näin asiakasohjelma uusii tunnuksen tai kirjautuu uudelleen. Tuntematon valtuutus, väärä salaisuus ja toisen valtuutuksen bearer-tunnus saavat kaikki saman pelkän 401-vastauksen.

## OAuth

Palvelin on OAuth 2.1 -valtuutuspalvelin, joka käyttää PKCE:tä (vain S256). Asiakasohjelmat rekisteröityvät Client ID Metadata Document -dokumentilla tai asiakasohjelman dynaamisella rekisteröinnillä. Palvelimen tietojen haku alkaa osoitteesta `/.well-known/oauth-authorization-server` ja valtuutuskohtaisesti osoitteesta `/.well-known/oauth-protected-resource/g/<grantId>`.

Asiakasohjelma lähettää parametrin `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Valtuutus valmistuu vain sille valtuutukselle, jonka resurssi nimeää, ja tunnus toimii vain kyseisen valtuutuksen URL-osoitteessa.

| Tunnus | Voimassaoloaika |
|---|---|
| Käyttötunnus | Lyhyempi näistä: 1 tunti tai valtuutuksen jäljellä oleva aika |
| Päivitystunnus | Lyhyempi näistä: 30 päivää tai valtuutuksen jäljellä oleva aika |

Tunnus ei koskaan ole voimassa valtuutustaan pidempään. Päivitystunnukset vaihtuvat käytettäessä, ja saman tunnuksen esittäminen kahdesti mitätöi valtuutuksen OAuth-istunnon.

## Laajuus

Valtuutus palvelee vain sitä konfiguraatiota, jonka se nimeää. Työkalukutsu, joka nimeää toisen konfiguraation, hylätään koodilla `REDIACC_GRANT_SCOPE` ennen kuin mitään ajetaan. Käyttäjä, jolla on useita konfiguraatioita, antaa yhden valtuutuksen konfiguraatiota kohti. Sallittujen luettelon ulkopuolinen työkalu, tai kirjoittava työkalu vain luku -valtuutuksessa, puuttuu työkaluluettelosta ja hylätään kutsuttaessa.

Agentti, joka saa työskennellä alkuperäisten parissa, tarvitsee silti hyväksynnän jokaiseen muutokseen. Se näyttää valtuutuksen antaneelle henkilölle linkin ja koodin, ja tämä hyväksyy täsmälleen kyseisen komennon pääsyavaimellaan. Kopioihin tehtävät muutokset eivät tarvitse hyväksyntää.

Alkuperäisen sovelluksen poistaminen vaatii enemmän. Valtuutusta antaessaan henkilö voi merkitä valintaruudun, jolloin agentti saa pyytää häneltä tällaista poistoa. Joka kerta hän näkee sitten erillisen sivun, vahvistaa pääsyavaimellaan ja kirjoittaa sovelluksen nimen. Kun sovellus poistetaan, se pysähtyy heti, ja kone säilyttää sen levyn vähintään seitsemän päivää. Siihen asti `rdc repo undelete` palauttaa sen ja `rdc repo up` käynnistää sen; portaalissa sen koneen sivu näyttää sen kohdassa ”Poistetut”. Sen jälkeen sen voi palauttaa vain varmuuskopiosta, jos sellainen on. Valtuutus, jossa valintaruutua ei ole merkitty, ei koskaan poista alkuperäistä, ja organisaatio voi kieltää tämän kaikilta jäseniltään. Itse ylläpidetyllä palvelimella tätä valintaruutua ei ole, eikä mikään yhdistetty agentti poista alkuperäistä.

## Alueet

Valtuutuksen tunniste alkaa sen alueella, esimerkiksi `eu_`. Pyyntöön, joka koskee valtuutusta toisen alueen palvelimella, vastataan koodilla 421 ja oikealla URL-osoitteella:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Vanhentuneet valtuutukset ja rajat

Valtuutus, joka on vanhentunut, mitätöity tai menettänyt avaimensa konfiguraation avaimen vaihdossa, vastaa yhä pyyntöön `initialize` ja palauttaa työkaluluettelon. Jokainen työkalukutsu palauttaa tällöin koodin `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` tai `REDIACC_KEY_ROTATED` ja kentän `reauthUrl`, jonka käyttäjä avaa antaakseen valtuutuksen uudelleen.

Jokainen valtuutus sallii 60 kutsua minuutissa ja 5 samanaikaisesti käsittelyssä olevaa kutsua. Jomman kumman rajan ylittävä kutsu palauttaa koodin `REDIACC_RATE_LIMITED` ja kentän `retryAfterSeconds`.

## Aiheeseen liittyvää

- [MCP-palvelimen käyttöönotto](/fi/docs/ai-agents-mcp)
- [Työkaluviite](/fi/docs/ai-agents-mcp-tools)
- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
