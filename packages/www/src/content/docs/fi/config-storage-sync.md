---
title: Konfiguraatiovaraston rekisteröinti ja synkronointi
description: "Yhdistä CLI konfiguraatiovarastoon, myös palvelimella ilman selainta (konesalaisuudella), lue ilman verkkoyhteyttä ja palauta versioita."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: fi
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Konfiguraatiovaraston rekisteröinti ja synkronointi

`rdc vault enable` yhdistää aktiivisen CLI-konfiguraation salattuun varastoon. Yhdistämisen jälkeen konfiguraatio synkronoituu jokaisen komennon yhteydessä, lukeminen toimii ilman verkkoyhteyttä ja vanhat versiot voi palauttaa.

## Yhdistä CLI

1. Kirjaudu sisään komennolla `rdc auth login`.
2. Aja `rdc vault enable`. CLI tulostaa linkin ja **parituskoodin**, kuten `7KQ2-M9XD-P4RT`.
3. Avaa linkki selaimessa, joka on kirjautunut samalle tilille, ja kirjoita päätteessä näkyvä parituskoodi.
4. Avaa lukitus avausavaimella.
5. CLI tallentaa laiteavaimensa käyttöjärjestelmän avainrenkaaseen ja ilmoittaa onnistumisesta.

Pyyntö vanhenee 10 minuutissa, ja Ctrl+C peruuttaa sen. CLI ja selain eivät koskaan keskustele suoraan, joten tämä toimii palvelimella ilman selainta, WSL:ssä selaimen ollessa Windowsissa tai puhelimella. Jos linkki on vaihdettu toiseen, parituskoodien vertailu epäonnistuu eikä mitään luovuteta.

Kun varasto on tyhjä, käyttöönotto alustaa sen paikallisesta konfiguraatiosta ja noutaa sisällön takaisin todistaakseen, että edestakainen siirto toimii. Kun palvelimella oleva kopio on vielä tyhjä, kuten portaalissa tehdyn ensimmäisen määrityksen jälkeen, CLI tarjoutuu lähettämään paikallisen konfiguraation siihen. Kun varastossa on jo sisältöä, käyttöönotto sovittaa sen yhteen paikallisen kanssa ja keskeytyy, jos niiden välillä on todellinen ristiriita, ellei `--force`-valitsinta anneta. `--config-id <id>` liittyy olemassa olevaan konfiguraatioon.

## Näytöttömät koneet

Palvelin tai CI-ajaja, jossa ei ole selainta, rekisteröidään konesalaisuudella.

1. Luo salaisuus sivulla **Konesalaisuudet**, kun varaston lukitus on avattu. `RM1-`-alkuinen salaisuus näytetään tunnisteineen vain kerran, ja se on rajattu portaalissa valittuun tiimiin.
2. Luo samalle tiimille API-tunnus, jolla on käyttöalue `config:enroll`. Toisen tiimin tunnus ei voi rekisteröidä salaisuutta.
3. Rekisteröi:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Salaisuus luetaan muuttujasta `REDIACC_MACHINE_SECRET`, muuten vakiosyötteestä, muuten piilotetusta kehotteesta. Se ei koskaan ole komentorivin argumentti. Konesalaisuus toimii sen jäsenen nimissä, joka loi sen. Sen mitätöiminen estää uudet rekisteröinnit ja mitätöi sen tunnukset.

## Lukeminen ja kirjoittaminen ilman verkkoyhteyttä

- **Lukeminen toimii ilman verkkoyhteyttä** salatusta välimuistista. Vanhentumisvaroitus kertoo välimuistissa olevan version ja ajan.
- **Kirjoittaminen vaatii palvelimen**. Ilman palvelinta komento epäonnistuu. Onnistunut komento tarkoittaa, että muutos on palvelimella.
- **Samanaikaiset muokkaukset** kahdelta koneelta yhdistetään niin, että CLI noutaa uusimman version, toistaa muutoksen ja lähettää tuloksen. Muualla yhtä aikaa tehty muokkaus ei siis katoa.
- **Paikallinen konfiguraatio**, jossa ei ole `remote`-lohkoa, toimii täysin ilman verkkoyhteyttä.

## Sinetöity paikallinen välimuisti

Varastoon yhdistetty konfiguraatio sinetöidään levyllä oletuksena. Jokainen välimuistitiedoston salaisuus tallennetaan salattuna satunnaisella avaimella, jota säilytetään käyttöjärjestelmän avainrenkaassa (Secret Service, Keychain, DPAPI tai Linux-ytimen avainrengas). Julkiset kentät, kuten koneiden ja säilöjen nimet, pysyvät luettavina, joten niiden luettelointiin ei tarvita avainta.

- **Sinetöinti tapahtuu seuraavalla kirjoituskerralla.** Olemassa oleva varastoon yhdistetty konfiguraatio sinetöidään, kun se tallennetaan seuraavan kerran, myös välimuistin päivityksessä, ja sen `.bak`-kopion päälle kirjoitetaan sinetöidyt tavut. Paikallista konfiguraatiota ei sinetöidä näin.
- **Valinnainen pääsalasana.** `rdc config master-password set` lisää salasanan avainrenkaan avaimen päälle, ja `change` ja `remove` hallitsevat sitä. Salasana luetaan kehotteesta tai valitsimen `--password-file` osoittamasta tiedostosta, ei koskaan arvovalitsimesta.
- **Sinetöinnin poistaminen käytöstä.** `rdc config seal off` pitää konfiguraation sinetöimättömänä, `rdc config seal on` sinetöi sen uudelleen ja `rdc config seal status` näyttää tilan.
- **Jos avainrenkaan avain katoaa**, esimerkiksi uudelleenkäynnistyksessä, joka tyhjentää Linux-ytimen avainrenkaan, CLI noutaa konfiguraation varastosta uudelleen, sinetöi sen uudella avaimella ja tulostaa yhden ilmoituksen. Ilman verkkoyhteyttä luettelointi toimii yhä, ja salaisuutta luettaessa CLI pyytää ajamaan komennon `rdc vault refresh`. Tallennettua API-tunnusta ei voi lukea avaimen katoamisen jälkeen, joten aja `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` poistaa sinetöinnin käytöstä.** Avain olisi selväkielisenä konfiguraation vieressä, joten kirjoitukset jatkuvat sinetöimättöminä ja niistä ilmoitetaan, ja `rdc config seal on` epäonnistuu.
- **Varaston poistaminen käytöstä** komennolla `rdc vault disable` tai valitsimella `--local` purkaa konfiguraation sinetöinnin ja poistaa avainrenkaan merkinnän.

## Mitä synkronoidaan

Konfiguraatiosta synkronoidaan kaikki paitsi nämä laitekohtaiset kentät: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` ja `account.e2ePublicKey`.

## Versiot ja palautus

Palvelin säilyttää jokaisesta konfiguraatiosta 50 viimeisintä versiota.

```bash
rdc vault versions
rdc vault restore <version>
```

Palautus julkaisee vanhan sisällön uutena versiona nykyisen päälle, ja jokainen laite saa sen seuraavalla noudollaan. `rdc vault status` näyttää yhteyden, ja `rdc vault disable` katkaisee sen.

## Aiheeseen liittyvää

- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Avaimet ja palautus](/fi/docs/config-storage-keys)
- [Konfiguraation rakenne](/fi/docs/architecture-config)
