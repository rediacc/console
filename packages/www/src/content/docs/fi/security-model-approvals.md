---
title: "Turvallisuusmalli: hyväksynnät, avaimen vaihto ja palautus"
description: "Pääsyavainten roolit, vaarallisten komentojen hyväksyminen, mitä organisaation avaimen vaihtuessa tapahtuu ja mitä voidaan palauttaa."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: fi
sourceHash: "603ffb0913a8a92e"
---

# Turvallisuusmalli: hyväksynnät, avaimen vaihto ja palautus

Tällä sivulla käsitellään lukituksen avaavat ja hyväksyvät pääsyavaimet, vaarallisten komentojen hyväksyntätilat, avaimen vaihto ja palautus. Laajempi malli kuvataan sivulla [Turvallisuusmalli](/fi/docs/security-model).

## Pääsyavainten roolit

| Rooli | Pääsyavain | Tarkoitus |
|---|---|---|
| Avausavain | PRF-pääsyavain: turva-avain, puhelin, iCloud Keychain, Google Password Manager, 1Password | Avaa konfiguraation |
| Hyväksyntäavain | Mikä tahansa pääsyavain, myös Bitwarden | Allekirjoittaa hyväksynnät; ei koskaan avaa konfiguraatiota |

Oletuksena yksi pääsyavain hoitaa molemmat, kun sillä voi avata lukituksen. Jäsen tai organisaatio voi vaatia erillisen hyväksyntäavaimen. Jokainen jäsen säilyttää palautuskoodin ja toisen avausavaimen.

## Hyväksynnät

- **Turvallinen tila (oletus).** Yksi kosketus vaarallista komentoa kohti. Jokainen hyväksyntä allekirjoittaa täsmälleen kyseisen komennon ja on voimassa kerran.
- **Dangerously allow.** Organisaatio ottaa sen käyttöön (oletuksena pois päältä). Jäsen kytkee sen päälle vähintään 15 minuutiksi ja enintään 8 tunniksi, ilmoituspalkki näkyy sen ollessa päällä, ja se päättyy, kun konfiguraatio lukittuu.
- **Ei kuulu tilan piiriin.** Alkuperäisiin säilöihin kohdistuvat toimet ja kokonaisen säilön poistot kysytään myös silloin, kun Dangerously allow on päällä, eikä Dangerously allow kata tekoälyn ehdottamia komentoja. Tekoäly kysyy jäseneltä ennen joitakin vaiheita, ja muut vaiheet voidaan suorittaa kysymättä.
- **Ajastetut rutiinit.** Turvallisuustarkistukset, varmuuskopiot ja kuntotarkistukset tekevät vain ylläpitäjän ennalta hyväksymät korjaustyypit hyväksytyillä koneilla ja säilöissä. Kaikki muu odottaa ihmistä.

## Avaimen vaihto

Organisaation avaimen vaihtamisella on neljä vaikutusta:

1. Jokainen nykyinen jäsen, jonka koodia ylläpitäjä on verrannut, saa uuden avaimen.
2. Jokainen konfiguraatio ja sen historia salataan uudella avaimella.
3. Palvelimen oma salaisuus korvataan.
4. Poistetut jäsenet eivät saa mitään.

Kahta koodia verrataan puhelussa tai kasvotusten: ylläpitäjä kirjoittaa kunkin jäsenen koodin, ja kukin jäsen kirjoittaa holvin koodin ennen uuden avaimen käyttöä. Palvelin ei näytä kumpaakaan koodia. Vaihtoehtoisesti organisaatio voi kutsua jokaisen jäsenen uudelleen avaimen vaihdon jälkeen.

## Mitä voidaan palauttaa

![Lukituksen avaamisen ja palautuksen reitit](/img/security-unlock-recovery.svg)

| Tilanne | Palautus |
|---|---|
| Kadonnut laite | Avaa lukitus toisella avausavaimella ja lisää sitten uusi kadonneen tilalle |
| Kadonneet avausavaimet | Avaa lukitus palautussarjalla ja rekisteröi sitten uusi pääsyavain |
| Kadonnut palautussarja | Luo se uudelleen toimivalla avausavaimella; vanha tuloste lakkaa toimimasta |
| Kaikki kadonnut | Omistaja tai ylläpitäjä lisää jäsenen uudelleen |
| Viimeinen avaimen haltija menettää kaiken | Ei voi palauttaa, minkä vuoksi pyydetään toista avausavainta ja toista avaimen haltijaa |
| Jäsen poistettu | Hänen avaimensa ja tunnuksensa poistuvat heti |

Palvelin epää avausavaimen poistamisen, jäsenen poistamisen tai jäsenen lähtemisen, jos sen jälkeen jäljelle jäisi alle kaksi avaimen haltijaa eikä palautuskoodia olisi.

## Aiheeseen liittyvää

- [Turvallisuusmalli](/fi/docs/security-model)
- [Tietoturvatiedotteet](/fi/docs/security-advisories#approvals)
- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
