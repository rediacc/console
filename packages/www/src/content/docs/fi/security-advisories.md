---
title: Tietoturvatiedotteet
description: Miten tietoturvatiedotteet tavoittavat tiimin, miten altistuminen tarkistetaan, kuka hyväksyy korjauksen ja miten vastaanotettavia tiedotteita hallitaan.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: fi
sourceHash: "07c071a3bfbb96a4"
---

# Tietoturvatiedotteet

Rediacc seuraa julkisia haavoittuvuuslähteitä, valikoi merkitykselliset kohdat ja toimittaa ne jokaiselle tiimille tapauksena. Tapaukseen kirjataan, koskeeko asia tiimin kontteja, kuka sitä hoitaa sekä mikä korjaus valittiin ja hyväksyttiin.

## Lähteet ja valikoitu syöte

- **Lähdetietueet** tulevat OSV-tietokannasta ja CISA:n Known Exploited Vulnerabilities -luettelosta. Lähde, jota ei tavoiteta, näytetään noutamattomana tietystä ajankohdasta lähtien, ei koskaan puhtaana.
- **Toimitetut tiedotteet** ovat Rediaccin julkaisemia kohtia: komponentit ja versiot, joita asia koskee, altistumisen testi, korjauskehote, vakavuus ja merkintä tunnetusta hyväksikäytöstä. Ne saapuvat allekirjoitettuna syötteenä, ja jokaisen kohdan allekirjoitus todennetaan ennen käyttöä.

Verkosta eristetyt asennukset tuovat syötetiedoston komennolla `rdc advisory import <file>`.

## Asetukset

Asetusten **Tietoturvatiedotteet**-kortilla valitaan vähimmäisvakavuus, ohitettavat komponentit ja se, vastaanotetaanko yleistiedotteet. Yleistiedote menee jokaiselle tiimille, koska sitä, koskeeko asia tiimiä, ei tiedetä ennen tarkistusta. Se tavoittaa oletuksena omistajan ja tiimin ylläpitäjät, ja jokainen käyttäjä voi kieltäytyä siitä. Tiimit, joilla on kokonaisuuden tunnisteita, saavat myös niitä vastaavat tiedotteet ([Agenttitoiminnot](/fi/docs/agentic-operations#stack-labels)).

## Tapaustaulu

`/account/advisories` luettelee tiimin tapaukset: vakavuuden, tilan, säilöt, joita asia koskee, ja tulokset, käsittelijän, yhteisen keskustelun ja avoimet kysymykset.

| Toiminto | Vaikutus |
|---|---|
| **Tarkista nyt** | Ajaa altistumistarkistuksen |
| **Korjaa tekoälyllä** | Suostumus, joka käynnistää mallin jäsenen omalla palveluntarjoajalla |
| **Ota käsittelyyn** | Merkitsee, että jäsen työstää tapausta; muut näkevät käsittelijän ja voivat liittyä keskusteluun |
| **Ohita**, **Torkuta** | Sulkee tapauksen perustelun kanssa tai piilottaa sen 1, 7 tai 30 päiväksi |

## Altistumistarkistus

`rdc advisory check <advisory-id> [<repo-ref>...]` ajaa tiedotteen testin kontteja vastaan ilman mallikutsua ja antaa jokaiselle kontille tuloksen: altis, haavoittuva mutta ei tavoitettavissa, ei haavoittuva tai tuntematon (jota ei koskaan tulkita turvalliseksi). Katso [Tietoturvatiedotteet: tarkistukset ja korjaukset](/fi/docs/security-advisories-fixes#exposure-check).

## Korjaustavat

[Korjaustavat](/fi/docs/security-advisories-fixes#strategies) on määritelty, ja jokaisen kohdalla kerrotaan tietojen menetys. Niitä tarjoava kysymyskortti on suunnitteilla eikä vielä käytössä.

## Hyväksynnät

Tällä hetkellä avustaja toimii tapauksen keskustelussa kuten missä tahansa muussakin keskustelussa: se kysyy ennen joitakin vaiheita, ja muut vaiheet voidaan suorittaa kysymättä ([Avustajan keskustelu](/fi/docs/ai-console#assistant-chat)). Suunnitteilla eikä vielä käytössä: tiimin ylläpitäjä päättää korjaustavan, hyväksynnän laajuuden ja jokaisen valinnan, jossa tietoja voi hävitä, ja ensimmäinen vastaus voittaa ja tallennetaan vastaajan nimellä.

Kun tämä on käytössä, yksi hyväksyntä kattaa yhden vaiheen, valitun korjaustavan kaikki sellaiset vaiheet yhdessä säilössä, jotka eivät vaaranna tietoja, saman korjaustavan jokaisessa säilössä, jota asia koskee, tai pysyvän luvan tiedotteen turvallisiin vaiheisiin nimetyissä säilöissä. Hyväksyntä on sidottu suunnitelmaan, joten eri suunnitelma tarvitsee oman hyväksyntänsä, ja se vanhenee 24 tunnin kuluttua. Vaihetta, joka voi hävittää tietoja, ei koskaan hyväksytä ennalta: hyväksyntä kysytään ajon aikana, eikä mikään lupa korvaa sitä.

### Hyväksyminen hälytyksestä

1. Avaa hälytys, joka vie osoitteeseen `/account/approve/` pyynnön kanssa.
2. Lue suunnitelma, joka näytetään ennen kuin mitään kysytään.
3. Hyväksy kyseiseen pyyntöön sidotulla pääsyavaimella. Ilman pääsyavainta käytetään kirjautunutta istuntoa ja lisävahvistusta.

Samalla sivulla hyväksytään CLI:stä tulevat komennot täsmäytyskoodin avulla. Hyväksy vain, kun koodi on sama kuin siellä, missä komento ajettiin. Vanhentunutta pyyntöä ei voi hyväksyä.

## Valikointi (root)

`/account/admin/advisories` on root-asennuksen laadintasivu. Se luettelee lähdetietueet, muokkaa valikoituja tiedotteita, esikatselee niitä testiaineistoja vasten ja julkaisee tai peruu ne. **Luonnostele tekoälyllä** käyttää Rediacc-krediittejä. Yleistiedotteen merkintä avaa tapauksen jokaiselle tiimille.

## Aiheeseen liittyvää

- [Tietoturvatiedotteet: tarkistukset ja korjaukset](/fi/docs/security-advisories-fixes)
- [Agenttitoiminnot](/fi/docs/agentic-operations)
- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
