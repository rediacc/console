---
title: "Konfiguraatiovaraston avaimet ja palautus"
description: "Avausavaimet, hyväksyntäavaimet, palautussarja, jäsenet ja organisaation avaimen vaihtaminen"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: fi
sourceHash: "4b0fbbc67679a59f"
---

# Konfiguraatiovaraston avaimet ja palautus

Jokainen jäsen avaa konfiguraation omilla avausavaimillaan ja hyväksyy vaaralliset komennot hyväksyntäavaimella. Tällä sivulla kuvataan avaintyypit, palautussarja, jäsenten hallinta ja organisaation avaimen vaihto. Käyttöönotto kuvataan sivulla [Konfiguraatiovarasto](/fi/docs/config-storage).

## Avaintyypit

| Rooli | Mitkä pääsyavaimet | Mitä se tekee |
|---|---|---|
| **Avausavain** | Pääsyavain, joka tuottaa PRF-salaisuuden | Avaa konfiguraation |
| **Hyväksyntäavain** | Mikä tahansa pääsyavain | Allekirjoittaa vaarallisten komentojen hyväksynnät |
| **Palautuskoodi** | `RC1-`-koodi palautussarjasta | Avaa konfiguraation, kun avausavainta ei ole käsillä |

Organisaatio voi ottaa Holvi-sivulla käyttöön asetuksen **Vaadi pääsyavaimet**. Silloin jäsenet avaavat lukituksen pääsyavaimella, ja ainoa muu tapa on palautuskoodi. Avausavaimia lisätään ja poistetaan Holvi-sivulla ilman, että mitään salataan uudelleen.

## Pääsyavainten yhteensopivuus

| Palveluntarjoaja | Avausavain | Hyväksyntäavain |
|---|:---:|:---:|
| YubiKey ja muut FIDO2-turva-avaimet | Kyllä | Kyllä |
| iCloud Keychain (macOS 15+, iOS 18+) | Kyllä | Kyllä |
| Google Password Manager | Kyllä | Kyllä |
| 1Password, Dashlane | Kyllä | Kyllä |
| Bitwarden-laajennus | Ei | Kyllä |
| Windows Hello | Ei | Kyllä |

Pöytäkone, jossa ei ole paikallista PRF-todentajaa, voi käyttää puhelinta: selain näyttää QR-koodin, ja puhelin hyväksyy pyynnön. Hybridi-PRF vaatii iOS-version 18.4 tai uudemman tai ajantasaisen Androidin.

## Palautussarja

Jokainen jäsen saa rekisteröinnin yhteydessä sarjan, jossa on varaston nimi, tilin sähköpostiosoite, koodi, koodin QR-kuva ja palautusohjeet. Tallennuksen tarkistus pyytää koodin 4 viimeistä merkkiä tai sen QR-koodin lukemista ennen kuin rekisteröinti jatkuu. Palautuskoodin käyttämisestä ilmoitetaan jokaiselle varaston jäsenelle, ja jäsen joko pitää koodin tai vaihtaa sen.

## Suoja ulos lukkiutumiselta

Palvelin kieltäytyy poistamasta avausavainta, poistamasta jäsentä tai hyväksymästä jäsenen lähtöä, jos sen jälkeen jäljelle jäisi alle kaksi avaimen haltijaa eikä yhtään palautuskoodia. Konesalaisuuksia ja agenttien valtuutuksia ei lasketa avaimen haltijoiksi. Jos viimeinen avaimen haltija menettää kaikki avausavaimet ja sarjan, varastoa ei voi palauttaa.

## Jäsenet

Jäseniä hallitaan portaalin sivulla **Holvin jäsenet**.

1. **Lisää.** Uusi jäsen luo avainparin selaimessa, ja ylläpitäjän avattu selain sinetöi organisaation avaimen sille.
2. **Todenna.** Ennen kuin avain jaetaan, jäsen lukee koodin omalta näytöltään puhelussa tai kasvotusten, ja ylläpitäjä kirjoittaa sen. Sitten ylläpitäjä lukee holvin koodin ääneen, ja jäsen kirjoittaa sen ennen avaimen avaamista. Portaali näyttää molemmat koodit avaustapojen sivulla.
3. **Poista.** Jäsenen avaimet ja tunnukset poistetaan heti. Kaksivaiheinen todennus ja uudelleentodennus vaaditaan.

## Organisaation avaimen vaihtaminen

Käytä Holvi-sivua tai aja:

```bash
rdc vault rotate-key
```

- Uuden avaimen saa jokainen jäsen, jonka koodin ylläpitäjä on kirjoittanut. Kukin heistä kirjoittaa seuraavan avauksen yhteydessä holvin koodin, jonka ylläpitäjä lukee ääneen. Kaikki muut kutsutaan uudelleen.
- Ylläpitäjä, joka avaa lukituksen pääsyavaimella, tallentaa ensin uuden palautussarjan. Vanha toimii, kunnes vaihto on valmis.
- Jokainen konfiguraatio, sen historia ja käytäntö salataan uudelleen.
- Poistetut jäsenet eivät saa mitään.
- Konesalaisuudet ja agenttien valtuutukset päättyvät, ja ne on myönnettävä uudelleen.

Organisaatio voi sen sijaan valita vaihtoehdon **Kutsu uudelleen avaimen vaihdon jälkeen**: uusi avain menee vain ylläpitäjälle, ja jokainen muu jäsen liittyy uudelleen kutsun kautta.

## Aiheeseen liittyvää

- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Konfiguraatiovaraston turvallisuus](/fi/docs/config-storage-security)
- [Turvallisuusmalli](/fi/docs/security-model)
