---
title: Tekoälyagenttien turvallisuus ja suojakaiteet
description: >-
  Miten Rediacc estää tekoälyavusteisia koodausapureita vuotamasta
  salaisuuksia, korvaamasta tunnistetietoja tai laajentamasta oikeuksia:
  yksi päätös jokaiselle käyttöpinnalle, opt-in ja käytäntökatto sekä
  tiivisteillä ketjutettu auditointiloki.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: fi
sourceHash: "deb45322557afc46"
---

Kun Claude Code, Cursor, Gemini CLI, Copilot CLI tai vastaava avustaja ohjaa `rdc`-komentoa, CLI tunnistaa sen ja soveltaa tiukempia sääntöjä kuin näppäimistön ääressä olevaan ihmiseen. Suojakaiteet pitävät, vaikka agentti yrittäisi puhua itsensä niistä läpi.

## Mitä agentit voivat ja eivät voi tehdä

- **Sallittu:** konfiguraation lukeminen salaisuudet peitettyinä (`config show`, `config field get`) sekä `config field set` kun vain julkiset kentät muuttuvat tai kun mukana annetaan oikea `--current`-arvo.
- **Hylätään, ihmiselle on vaihtoehto:** mikä tahansa `--reveal` (käytä `--digest`) ja `term connect <machine>` ilman säilöä (haarauta säilö ja yhdistä haaraumaan).
- **Hylätään, ei ohitusta:** `config edit` missä tahansa muodossa, `config field rotate`, konfiguraation varmuuskopion palauttaminen ja `vault disable`. Samoin käytännön, tilipalvelimen, konfiguraatiovaraston yhteyden, tekoälypalvelun tarjoajan osoitteen, pilvipalveluntarjoajan moduulin lähteen tai koneille asennettavan ohjelman polun muuttaminen (rdc asentaa ohjelman). Ihminen tekee nämä päätteellä.
- **Hylätään ilman ihmisen lupaa:** alkuperäisen säilön (tuotantosäilön) muuttaminen, sen muuttaminen, kuka saa kirjautua koneelle (`config access`, `machine access`), sekä klusterin tai tietovaraston elinkaaritoiminnot.

Jokainen hylkäys kirjataan [auditointilokiin](/fi/docs/ai-agents-safety-audit). Koko dokumentin muokkaamiseen konfiguraatiossa ei ole agentille reittiä, koska konfiguraatiossa on jokaisen säilön levyavain.

## Miten agentit tunnistetaan

CLI pitää prosessia agenttina, kun `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` tai `COPILOT_CLI` on `1`, tai `CURSOR_TRACE_ID` on asetettu, joko prosessin omassa ympäristössä tai Linuxissa minkä tahansa yläprosessin ympäristössä. Siksi omat muuttujansa tyhjentävä agentti tunnistetaan silti. Tunnistusta ei voi kytkeä pois, ja MCP-etäkutsut lasketaan aina agentin kutsuiksi.

## Yksi päätös: ihmisen lupa ja käytännön yläraja

CLI, molemmat MCP-palvelimet, `rdc --proxy` ja verkkokonsoli käyttävät samaa päätöstä, joten ne hylkäävät ja sallivat samat asiat. Agentti toimii vain, kun molemmat ehdot täyttyvät.

1. **Käytännön yläraja.** Organisaation käytäntö, jota tiimin käytäntö kaventaa, päättää, mitä komentoja, koneita ja säilöjä kutsuja saa käyttää ja sallitaanko alkuperäisten säilöjen muutokset ja klusteritoiminnot lainkaan. Ilman käytäntötietuetta omistajat ja ylläpitäjät saavat toimia, jäsenet eivät. Komentopalvelun kautta alkuperäisen sovelluksen muutos vaatii silloin ihmisen pääsyavaimen juuri sitä vaihetta varten. Yksikään yhdistetty tekoäly ei tee tällaista muutosta, eikä mikään ilman ihmistä ajettava tehtävä. Vain omistajat ja ylläpitäjät kirjoittavat tallennetun konfiguraation organisaatiokäytännön, tiimin ylläpitäjä voi kirjoittaa myös kyseisen tiimin käytännön, ja paikallisessa konfiguraatiotiedostossa voi olla oma käytäntönsä, jonka `rdc` antaa vain ihmisen muuttaa ([Turvallisuusmalli](/fi/docs/security-model#policy)).
2. **Ihmisen lupa.** Ylärajan sisällä ihminen nimeää alkuperäisen säilön tai klusterin, jota agentti saa muuttaa.
   - **Paikalliset agentit:** aseta päätteessä ympäristömuuttuja `REDIACC_ALLOW_GRAND_REPO` (säilöjen nimet tai `*`) tai `REDIACC_ALLOW_CLUSTER_OPS` (klustereiden nimet tai `*`) ja käynnistä sitten agentti. Muuttujaa, jonka agentti asettaa kesken istunnon, ei lasketa.
   - **Etäagentit:** luvat ovat osa valtuutusta ([MCP-etäpalvelin](/fi/docs/ai-agents-mcp-remote)).

Lupa ei koskaan laajenna ylärajaa. Haaraumat eivät tarvitse lupaa, ja säilö, jota CLI ei pysty tunnistamaan, lasketaan alkuperäiseksi.

Tarkistus on Windowsissa heikompi kuin Linuxissa ja macOS:ssä. Jos CLI ei pysty todentamaan lupaa, se hylkää sen ja ilmoittaa, ettei todentaminen ollut käytettävissä. `rdc`:n asentaminen uudelleen korjaa tämän.

Alkuperäisen säilön tuhoava muutos, kuten `repo delete`, kysyy silti ensin: MCP-asiakasohjelma näyttää kehotteen, ja CLI:ssä ihminen ajaa komennon uudelleen valitsimella `--confirm-grand <repo>`.

Jokaisella hylkäyksellä on pysyvä virhekoodi, kuten `POLICY_DENIED`, `GRAND_REPO_DENIED` tai `AGENT_OPT_IN_MISSING`, joten skripti voi toimia koodin mukaan ([JSON-tuloste](/fi/docs/ai-agents-json-output)).

## Käyttäytymiseen perustuvan mallin rajat

Suojakaiteet perustuvat käyttäytymiseen, eivät kryptografiaan. Agentti, jota ajetaan samana käyttäjänä, joka omistaa konfiguraatiotiedoston, voi lukea ja muuttaa tiedostoa suoraan, myös sen paikallista käytäntöä. Jos haluat kryptografisen valvonnan, käytä [salattua konfiguraatiovarastoa](/fi/docs/config-storage), jossa palvelin hylkää kirjoituksen, jonka `--current`-ennakkoehto ei täsmää.

## Mitä Rediacc ei eristä

Suojakaiteet suojaavat Rediaccin omia resursseja, eivät kolmansien osapuolten palveluja, joiden tunnistetiedot ovat säilön sisällä. Haarauma kopioi emon levyn, myös `.env`-tiedostot. Katso [Salaisuudet, peittäminen ja haaraumat](/fi/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Aiheeseen liittyvää

- [Salaisuudet ja peittäminen](/fi/docs/ai-agents-safety-secrets)
- [Auditointiloki](/fi/docs/ai-agents-safety-audit)
- [MCP-palvelimen käyttöönotto](/fi/docs/ai-agents-mcp)
- [Turvallisuusmalli](/fi/docs/security-model)
