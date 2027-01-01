---
title: MCP-palvelimen käyttöönotto
description: Yhdistä tekoälyagentit Rediacc-infrastruktuuriin Model Context Protocol (MCP) -palvelimella.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: fi
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) antaa tekoälyagentin kutsua `rdc`-toimintoja työkaluina komentotulkin komentojen kirjoittamisen sijaan. Rediaccilla on kaksi MCP-palvelinta, jotka käyttävät samaa työkalurekisteriä: paikallinen palvelin, joka toimii käyttäjän koneella, ja etäpalvelin, joka palvelee yhtä valtuutusta agenttia kohti.

| Palvelin | Siirtotapa | Käynnistyy | Työkalut |
|---|---|---|---|
| Paikallinen | stdio | `rdc mcp serve`, agentin käynnistämänä | Kaikki työkalut |
| Etä | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Kaikki paitsi [vain paikalliset työkalut](/fi/docs/ai-agents-mcp-tools#local-only-tools) |

Paikallinen palvelin edellyttää, että `rdc` on asennettu ja että sen konfiguraatiossa on vähintään yksi kone. Etäpalvelin edellyttää valtuutusta konfiguraatioon.

## Paikallinen palvelin

`rdc mcp serve` käynnistää MCP-palvelimen stdion kautta. Agentti käynnistää sen aliprosessina, ja jokainen työkalukutsu ajaa vastaavan `rdc`-komennon nykyisellä konfiguraatiolla ja SSH-avaimilla. Kutsujen välillä ei säilytetä mitään.

### Claude Code

1. Lisää palvelin projektin `.mcp.json`-tiedostoon:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Jos haluat käyttää nimettyä konfiguraatiota, lisää `"--config", "production"` kohtaan `args`.
3. Käynnistä Claude Code uudelleen, jotta se lataa palvelimen.

### Cursor

1. Avaa Settings, sitten MCP Servers ja sitten Add Server.
2. Aseta nimeksi `rdc`, komennoksi `rdc mcp serve` ja siirtotavaksi stdio.

### Valitsimet

| Valitsin | Oletus | Kuvaus |
|--------|---------|-------------|
| `--config <name>` | Oletuskonfiguraatio | Nimetty konfiguraatio jokaiselle komennolle |
| `--timeout <ms>` | `120000` | Komennon aikakatkaisu millisekunteina |

Komento, joka kestää aikarajaansa pidempään, palauttaa työn tunnisteen. Agentti seuraa sitä komennoilla `job_wait` ja `job_logs`, kunnes työ valmistuu.

## Etäpalvelin

Jokaisella alueella toimii yksi MCP-palvelin. Jokainen agentti yhdistää yhden valtuutuksen URL-osoitteeseen. Valtuutus nimeää konfiguraation, vanhenemisajan ja laajuuden: vain luku -asetuksen, sallittujen työkalujen luettelon sekä koneiden ja säilöjen nimimallit. Vuorovaikutteiset asiakasohjelmat, kuten claude.ai, kirjautuvat OAuthilla, ja ilman käyttöliittymää toimivat agentit lähettävät agentin bearer-tunnuksen. Tunnistetiedot, tunnusten voimassaoloajat, alueet ja pyyntörajat kuvataan sivulla [MCP-etäpalvelin](/fi/docs/ai-agents-mcp-remote).

## Työkalut

[Työkaluviite](/fi/docs/ai-agents-mcp-tools) luettelee jokaisen työkalun kuvauksineen ja kertoo, onko se tuhoava, sekä esittää esimerkkikeskusteluja.

Kun agentti yhdistää, palvelin lähettää lyhyen johdannon: mitä alkuperäinen ja haarauma ovat, mitä tämä yhteys saa tehdä ja mitä tehdä hylkäyksen jälkeen. Työkalu `help` hakee kaikista `rdc`-komennoista ja englanninkielisestä dokumentaatiosta. Se vastaa täsmällisellä komentorivillä, sen ajavalla työkalulla, jos sellainen on, ja dokumentaatiosivulla. Se on jokaisessa yhteydessä, eikä se muuta mitään.

Jotkin tekoälysovellukset lataavat palvelimen kaikki työkalut kerralla. Valitse niille valtuutusta luodessasi **Täytä kenttään 20 tärkeintä työkalua**. Sovellukset, jotka hakevat työkaluja tarpeen mukaan, toimivat parhaiten koko luettelolla.

Hylätty kutsu kertoo, mitä puuttuu, ja nimeää komennon tai sivun, jos ihminen voi tehdä asialle jotain.

## Turvallisuus

Alkuperäiset (grand) säilöt pysyvät suljettuina agentilta, ellei ihminen salli niitä ennen agentin käynnistämistä, ja vain silloin, kun organisaation käytäntö sallii sen. Haaraumat eivät vaadi erillistä sallimista.

1. Aseta salliva ympäristömuuttuja päätteessä ennen kuin käynnistät agentin, joka ajaa palvelinta:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Käynnistä agentti samasta päätteestä.

Muuttuja, jonka agentti asettaa kesken istunnon, ei kelpaa. Säilökohtaiset salaisuudet voi lukea tiivisteinä, mutta niitä ei koskaan voi kirjoittaa MCP:n kautta: agentti välittää ihmiselle komennon virheen `next.options[].run`-kentästä. Katso [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety) ja [Säilön salaisuudet](/fi/docs/repositories-secrets).

Teksti, jonka agentti lukee, esimerkiksi tiedosto tai loki, voi sisältää jonkun muun kirjoittaman käskyn. Haaraumassa agentti voi noudattaa sitä kysymättä ihmiseltä, ja haaraumassa on kopio alkuperäisen datasta. Käytä etäpalvelinta ja vain luku -valtuutusta, kun agentti lukee tiedostoja epäluotettavasta lähteestä. Palvelin hylkää jokaisen muutoksen, eikä agentti voi ajaa säilössä omaa komentoaan. Säilön oman kuntotarkistuksen se voi käynnistää.

## Aiheeseen liittyvää

- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
- [Claude Coden käyttöönotto](/fi/docs/ai-agents-claude-code)
- [JSON-tulosteen viite](/fi/docs/ai-agents-json-output)
