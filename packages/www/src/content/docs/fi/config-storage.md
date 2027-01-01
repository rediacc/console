---
title: Konfiguraatiovarasto
description: Salattu CLI-konfiguraation synkronointi laitteiden ja tiimin jäsenten välillä, avausavaimet, hyväksynnät ja tiimikohtaiset konfiguraatiot
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: fi
sourceHash: "3e4b39aca00657ee"
---

# Konfiguraatiovarasto

Konfiguraatiovarasto pitää organisaation CLI-konfiguraatiot synkronoituina laitteiden ja tiimin jäsenten välillä. Konfiguraatiot salataan laitteella ennen lähettämistä, joten palvelin tallentaa vain salatekstiä eikä koskaan säilytä avainta, joka avaisi niitä. Miltä tämä suojaa ja miltä ei, kerrotaan sivulla [Konfiguraatiovaraston turvallisuus](/fi/docs/config-storage-security).

## Näin se toimii

- **Organisaation avain.** Yksi avain salaa kaikkien tiimien konfiguraatiot, ellei [tiimien eristys](#team-isolation) ole käytössä. Jokaisella jäsenellä on siitä sinetöity kopio.
- **Avaustavat.** Avausavain, joka on holvin avaava pääsyavain, tai palautuskoodi. Kumpi tahansa avaa konfiguraation.
- **Hyväksyntäavaimet.** Mikä tahansa pääsyavain. Se allekirjoittaa vaaralliset komennot eikä koskaan avaa konfiguraatiota.

Lukitus avataan laitekohtaisesti. Yhden avaamisen jälkeen päivittäinen CLI-työ ei vaadi pääsyavaimen kosketusta.

## Käyttöönotto

Edellytykset: tilin kaksivaiheinen todennus, PRF-tukea tarjoava pääsyavainpalvelu (tai puhelin QR-koodin kautta) sekä Chrome 133+, Edge 133+, Firefox 130+ tai Safari 17+.

1. Avaa portaalin asetuksista **Holvi** ja napsauta **Ota holvi käyttöön**.
2. Rekisteröi avausavain ja napsauta **Luo konfiguraatiovarasto**.
3. Tallenna **palautussarja**. Käyttöönotto ei valmistu ilman sitä.
4. Lisää toiselle laitteelle erillinen hyväksyntäavain, jotta hyväksynnät toimivat edelleen, jos yksi laite katoaa.
5. Yhdistä CLI:

```bash
rdc vault enable
```

Komento tulostaa linkin ja parituskoodin. Avaa linkki selaimessa, jossa olet kirjautuneena samalle tilille, vahvista koodi ja avaa lukitus. Lisätietoja on sivulla [Rekisteröinti ja synkronointi](/fi/docs/config-storage-sync).

## Avausavaimet ja hyväksyntäavaimet

Oletuksena yksi pääsyavain hoitaa molemmat tehtävät, kun sillä voi avata lukituksen. Jäsen tai koko organisaatio voi vaatia erillisen hyväksyntäavaimen. Pääsyavainten yhteensopivuus ja palautussarja kuvataan sivulla [Avaimet ja palautus](/fi/docs/config-storage-keys).

## Hyväksynnät

Vaarallinen komento muuttaa tai poistaa tietoja koneella tai säilössä.

- **Turvallinen tila (oletus).** Jokainen vaarallinen komento pyytää yhden hyväksyntäavaimen kosketuksen, joka kelpaa kyseiselle komennolle kerran.
- **Dangerously allow.** Oletuksena pois päältä. Omistaja tai ylläpitäjä ottaa sen käyttöön organisaatiolle, minkä jälkeen jäsen kytkee sen päälle vähintään 15 minuutiksi ja enintään 8 tunniksi. Ilmoituspalkki näkyy, kunnes aika päättyy.
- **Ei kuulu tilan piiriin.** Alkuperäisiin säilöihin kohdistuvat toimet ja kokonaisen säilön poistot kysytään myös silloin, kun Dangerously allow on päällä, eikä Dangerously allow kata tekoälyn ehdottamia komentoja. Tekoäly kysyy jäseneltä ennen joitakin vaiheita, ja muut vaiheet voidaan suorittaa kysymättä.

## Tiimikohtaiset konfiguraatiot

Organisaation asetus määrää, kuinka monta konfiguraatiota tiimillä voi olla. Omistaja tai ylläpitäjä muuttaa sitä Holvi-sivulla vahvistettuaan henkilöllisyytensä.

| Asetus | Toiminta |
|---|---|
| **Yksi** (oletus) | Jokaisella tiimillä on yksi konfiguraatio. |
| **Useita** | Tiimillä voi olla useampi kuin yksi. |

- Organisaatioilla, joilla oli jo useita konfiguraatioita tiimiä kohti, asetus on aluksi **Useita**. Takaisin asetukseen **Yksi** ei voi vaihtaa niin kauan kuin jollakin tiimillä on useampi kuin yksi.
- Tiimin ensimmäinen konfiguraatio on sen **oletus**, ja konsoli avaa sen. Kun oletus poistetaan, tiimin vanhimmasta jäljellä olevasta konfiguraatiosta tulee oletus.
- Asetuksella **Yksi** komento `rdc vault enable` tarjoutuu liittymään olemassa olevaan konfiguraatioon, jos tiimillä on jo sellainen. Ilman päätettä se päättyy virheeseen, jossa mainitaan konfiguraation tunniste. Liity suorittamalla komento uudelleen valitsimella `--config-id <id>`.

## Konfiguraatioiden nimeäminen

Konfiguraatiolla voi olla nimi, esimerkiksi `prod-eu`. Nimi salataan selaimessa tai CLI:ssä ennen lähettämistä, joten palvelin tallentaa vain salatekstiä eikä koskaan lue sitä. Nimet ovat yksilöllisiä tiimin sisällä, niitä verrataan kirjainkoosta ja ylimääräisistä välilyönneistä välittämättä, ja niiden pituus on 1–64 merkkiä. Nimettömästä konfiguraatiosta näytetään sen lyhyt tunniste.

```bash
rdc vault enable --name prod-eu
```

- **Olemassa oleva nimi.** CLI liittyy tiimin samannimiseen konfiguraatioon ilman kehotetta.
- **Uusi nimi.** CLI luo sen nimisen konfiguraation.
- **Varattu nimi.** Komento päättyy ja ilmoittaa olemassa olevan konfiguraation tunnisteen. Valitse toinen nimi tai liity antamalla `--config-id <id>`.
- **Oletus.** Ilman valitsinta `--name` käytetään paikallisen konfiguraation nimeä.

Portaalissa **Nimeä** antaa nimettömälle konfiguraatiolle nimen, ja uudelleennimeäminen muuttaa sen. Avaimen vaihto salaa jokaisen nimen uudelleen.

## Muiden jäsenten muutokset
<!-- proof: config-change-toast -->

Kun toinen jäsen lähettää muutoksen, portaali saa tiedon uudesta versiosta viiden minuutin kuluessa tai heti, kun ikkuna saa kohdistuksen, ja jokainen lukija näkee, kuka sen kirjoitti.

- **Ponnahdusilmoitus.** Avattu portaali lataa uudemman version itsestään ja näyttää ilmoituksen, kuten `v43 by <name>, 2 min ago: machines/x changed`, jossa on kaksi ensimmäistä muuttunutta polkua ja muiden määrä. Käyttäjän oma muutos, joka on tehty toisella tietokoneella tai CLI:llä, näkyy muodossa `v43 by you, outside this tab`. Kun nimeä ei tiedetä, näkyy `a member of the organization`.
- **Lukittu.** Lukittu portaali ei lataa mitään ja näyttää ilmoituksen `Config changed (v43 by <name>). Unlock to load.` kerran versiota kohti, samoin sanoin myös käyttäjän omasta muutoksesta.
- **Editorin yhdistäminen.** Konfiguraatioeditori ei koskaan korvaa tallentamattomia muutoksia. Se näyttää ilmoituspalkin uudemmasta versiosta ja yhdistää tallennettaessa: eri kenttiin tehdyt muokkaukset yhdistetään, ja molemmin puolin muutettu kenttä luetellaan, jotta kullakin rivillä voi pitää oman muokkauksen tai ottaa toisen version. Tallentaminen on pois käytöstä, kunnes jokaiselle riville on tehty valinta ja tulos läpäisee rakennetarkistuksen.
- **CLI.** `rdc vault status` näyttää välimuistissa olevan version ja palvelimen version sekä sen, kuka sen kirjoitti ja milloin. Ilman yhteyttä se tulostaa `serverVersion: unknown`. Lähetys, jossa on edelleen ristiriita kolmen yrityksen jälkeen, ilmoittaa palvelimen version ja tekijän ja ohjaa komentoon `rdc vault refresh`.

## Tiimien eristys
<!-- proof: config-isolation -->

Oletuksena kaikkien tiimien konfiguraatioilla on yksi yhteinen organisaation avain, ja palvelin päättää, kuka lukee minkäkin tiimin tietoja. Kun tiimien eristys on päällä, jokaisella tiimillä on oma konfiguraatiovarasto ja oma avain, joten yhden tiimin jäsenellä ei ole avainta toisen tiimin konfiguraatioihin.

Organisaation siirtäminen tiimikohtaisiin varastoihin ei ole mahdollista tässä versiossa. Aiemmin siirtynyt organisaatio pitää tiimivarastonsa ja voi palata takaisin.

### Mitä jäsenet näkevät

- **Portaali.** Seuraava lukituksen avaaminen avaa jäsenen tiimien varastot. Kun jäsen avaa varaston ensimmäistä kertaa, portaali kysyy sen holvin koodia, jonka omistaja tai ylläpitäjä lukee puhelussa tai kasvotusten.
- **CLI.** Ensimmäinen komento muutoksen jälkeen ilmoittaa, että konfiguraatio on siirretty. Jos laitteella on jo pääsy tiimin varastoon, komennon suorittaminen uudelleen riittää. Muuten viestissä näkyy suoritettava komento `rdc vault enable`.

### Käytöstä poistaminen

Vain omistaja voi tehdä tämän portaalissa osoitteessa `/account/config-storage/isolation` valinnalla **Poista tiimien eristys käytöstä**. Selain siirtää kaikki tallennetut versiot takaisin organisaation varastoon ja poistaa tiimivarastot. Ensin omistaja kirjoittaa jokaisen sellaisen jäsenen koodin, jolla oli vain tiimivarasto. Sen jälkeen sivu näyttää linkin, jolla nämä jäsenet avaavat organisaation varaston.

Tiimien konfiguraatioita voi vain lukea, kunnes siirto on valmis. Jos välilehti sulkeutuu, avaa sivu uudelleen: siirto jatkuu jäljellä olevista tiimeistä.

### Mitä se ei suojaa

- **Aiemmat kopiot.** Kuka tahansa, jolla organisaation avain oli ennen muutosta, voi yhä avata sitä ennen tehtyjä kopioita, kuten offline-välimuistin tai varmuuskopion. Eristys suojaa sen, mitä kirjoitetaan sen jälkeen.
- **Organisaatiotason konfiguraatio.** Sitä ei eristetä, joten salaisuus, jota jonkin tiimin ei pidä nähdä, ei kuulu siihen.
- **Omistajat ja ylläpitäjät.** He voivat avata jokaisen tiimivaraston.
- **Vihamielinen palvelin.** Se tarjoilee portaalin koodin, joten se voisi lukea sen, minkä selain purkaa.

Muutoksen jälkeen [vaihda organisaation avain](/fi/docs/config-storage-keys#change-the-organization-key), jotta entisten jäsenten vanha avain ei enää avaa organisaatiotason konfiguraatiota.

## Ei vielä saatavilla

- Toisen oletuskonfiguraation valitseminen portaalista.
- Organisaation siirtäminen tiimikohtaisiin konfiguraatiovarastoihin.

## Aiheeseen liittyvää

- [Avaimet ja palautus](/fi/docs/config-storage-keys), pääsyavaimet, palautussarja, jäsenet ja avaimen vaihto
- [Rekisteröinti ja synkronointi](/fi/docs/config-storage-sync), näytöttömän koneen rekisteröinti, lukeminen ilman yhteyttä, versiot
- [Konfiguraatiovaraston turvallisuus](/fi/docs/config-storage-security), suojaus, rajoitukset ja vianmääritys
- [Turvallisuusmalli](/fi/docs/security-model), kuka näkee mitäkin
- [Verkkokonsoli](/fi/docs/web-console), lukituksen avaaminen selaimessa
