---
title: "Poikkeamaraportit: vaiheittaiset, allekirjoitetut ja todennettavat"
description: "Luo poikkeaman ennakkovaroitus, ilmoitus ja loppuraportti JSON-, STIX 2.1- tai PDF-muodossa allekirjoitettuina ja todennettavina, kentät NIS2:een ja GDPR:ään yhdistettyinä."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: fi
sourceHash: "e5e95424f08100dd"
---

# Poikkeamaraportit

Ilmoitetusta poikkeamasta ([Poikkeamiin reagointi](/fi/docs/incident-response)) syntyy kolme vaiheittaista raporttia viranomaiselle toimitettavaksi. Raportit ovat suunnitteilla eivätkä vielä saatavilla Rediaccin ylläpitämillä tileillä. Rediacc laatii asiakirjat näytön perusteella. Asiakas arvioi itse, onko poikkeama merkittävä tai ilmoitettava, ja jokaisessa raportissa todetaan tämä. Rediacc ei toimita mitään asiakkaan puolesta.

## Vaiheet

Jokainen vaihe sisältää myös edellisen vaiheen osiot.

| Vaihe | Määräaika | Lisää |
|---|---|---|
| Ennakkovaroitus | 24 tuntia tietoon tulosta | Otsaketiedot, aikajana, vaarantumisen tunnusmerkit, epäily vihamielisestä teosta ja rajat ylittävistä vaikutuksista |
| Ilmoitus | 72 tuntia tietoon tulosta | Alustava arvio, vaikutus tietoihin ja ATT&CK-tekniikat |
| Loppuraportti | Yksi kalenterikuukausi ilmoituksesta | Juurisyy ja lieventävät toimet |

Loppuraportti tulee ilmoituksen jälkeen, joten luo ensin ilmoitus. Jokaisen tiedon kohdalla kerrotaan, mihin se perustuu: havaittu näytöstä, asiakkaan syöttämä vai päätelty. Päätellyllä tiedolla on luotettavuusarvio ja perustelu. Alustava arvio, tietoluokat, jäsenvaltiot, epäilty syy, tehdyt toimenpiteet, yhteyspiste ja tekniikat syötetään poikkeaman sivulla ennen luomista.

## Luo raportti

Siellä, missä raportit ovat saatavilla, ne luodaan näin:

1. Avaa poikkeaman sivu ja täytä vaiheen asiakastiedot.
2. Lataa vaihe tarvitsemassasi muodossa tai aja:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` toimii vain yhdessä valitsimen `--stage` kanssa, ja sen oletus on `json`. Tiedosto nimetään raportin tunnuksen mukaan.

| Muoto | Käyttö |
|---|---|
| JSON | Ensisijainen, todennettava muoto |
| STIX 2.1 | Tunnusmerkkien kokoelma uhkatiedustelutyökaluille |
| PDF | Luettava asiakirja, jossa on vastuuvapauslauseke, QR-koodi ja raportin tiiviste jokaisessa alatunnisteessa |

PDF-raportit ovat saatavilla kaikilla verkkosivuston kielillä.

## Todenna raportti

Jokainen raportti on allekirjoitettu, joten allekirjoituksen jälkeinen muutos havaitaan. Tarkistustapoja on kolme:

- **Todennussivu.** PDF:n QR-koodi avaa sivun `/account/verify/report/<id>`. Tarkistus tehdään selaimessa, eikä mitään lähetetä. JSON-tiedosto tarkistetaan kokonaan. PDF:stä voidaan verrata vain raportin tiivistettä, joten todenna se JSON, josta PDF on tehty.
- **CLI.** JSON-raportille:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Komento päättyy koodiin `1`, jos sisältö tai allekirjoitus ei täsmää.
- **Näytön leima.** Jokaisen raportin sisällä on toiminnon **Todenna näyttö** tulos kyseiseltä aikaväliltä.

## Kenttien vastaavuus

Raportin kentät vastaavat NIS2:n 23 artiklan 4 kohtaa ja GDPR:n 33 artiklan 3 kohtaa, joten sisältö siirtyy ilman uudelleen kirjoittamista. DORA:n merkittävän poikkeaman lomake (täytäntöönpanoasetus (EU) 2025/302, liite I) on oma raporttikokonaisuutensa omine numeroituine kenttineen, eikä sitä johdeta NIS2-vaiheista. Esimerkiksi tietoon tulon aika vastaa NIS2:n 23 artiklan 4 kohdan a alakohtaa ja GDPR:n 33 artiklan 1 kohtaa, ja tapahtumien kulku 23 artiklan 4 kohdan d alakohtaa ja 33 artiklan 3 kohdan a alakohtaa. Kenttä, jolle ei ole vastinetta jossakin sääntelyssä, kertoo syyn.

## Mitä raportti ei väitä

- Liikennetietueet osoittavat määrän ja kohteen, eivät sisältöä.
- Asiakas arvioi itse, onko poikkeama merkittävä tai ilmoitettava.

## Aiheeseen liittyvää

- [Poikkeamiin reagointi](/fi/docs/incident-response)
- [Forensiikka](/fi/docs/forensics)
- [Tietoturvapoikkeamien käsittely](/fi/docs/security-incident-response)
