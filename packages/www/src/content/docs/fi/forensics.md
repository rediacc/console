---
title: "Forensiikka: näyttöä murretun säilön sisältä"
description: "Tallenna verkkovuot ja arkaluonteisten tiedostojen avaukset säilökohtaisesti valitsemallasi keräystasolla, allekirjoitettuna ja ketjutettuna näyttönä, joka säilyy murron yli."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: fi
sourceHash: "a4fb641949a85020"
---

# Forensiikka

Forensiikka vastaa kahteen kysymykseen sen jälkeen, kun säilön sisällä oleva ohjelmisto on murrettu: milloin dataa vietiin ja mitä dataa. Rediacc ei voi paikata kolmannen osapuolen ohjelmiston aukkoa, joten se tallentaa näyttöä, joka säilyy murron yli. Koneella toimiva kerääjä kirjoittaa tietueet säilön ulkopuolelle, ja ne lähetetään tallennustilaan, jota asiakkaan ylläpitäjät eivät voi muokata. Tämä tallennustila on suunnitteilla eikä vielä saatavilla Rediaccin ylläpitämillä tileillä, joten siellä ei säilytetä tietueita.

Tietueet todistavat määrän, kohteen ja ajankohdan, eivät sisältöä. [Poikkeamien käsittelyprosessi](/fi/docs/incident-response) lukee niitä, ja [poikkeamaraportit](/fi/docs/incident-reports) muuttavat ne allekirjoitetuiksi asiakirjoiksi viranomaiselle.

## Mitä tallennetaan

Tietoja kerätään säilökohtaisesti.

| Tietue | Sisältö |
|---|---|
| Verkkovuo | Aika, prosessi, kohdeosoite ja portti, protokolla, lähteneet ja saapuneet tavut, DNS-nimi, ASN ja maa, kun ne tiedetään |
| Tiedoston avaus | Aika, prosessi ja polku, kun polku on arkaluonteisten luettelossa |
| Elonmerkki | Allekirjoitettu merkintä jokaisessa erässä, joten pysäytetty kerääjä näkyy aukkona eikä hiljaisuutena |

Arkaluonteisten tiedostojen oletusluettelo kattaa `.env`-tiedostot, avaimet, varmenteet, salasanatietokannat ja tietokantavedokset. Säilö voi laajentaa luetteloa tai korvata sen. Hyötykuormia ja tiedostojen sisältöä ei koskaan tallenneta.

## Aseta keräystaso

Jokaisella säilöllä on yksi taso. Ylempi taso tallentaa kaiken, minkä alempikin.

| Taso | Mitä tallennetaan |
|---|---|
| `basic` | Yhteenveto 5 minuutin välein kohdetta, porttia ja protokollaa kohti |
| `standard` | Liikennetietue joka minuutti, prosessi ja DNS-nimi mukana |
| `full` | Standard-tason tiedot sekä tiedostojen avaukset arkaluonteisissa poluissa |

```bash
rdc forensics level mail standard
```

Tasoa rajoittaa se, mitä paketti sisältää, eikä paketti, jossa ei ole forensiikan kiintiötä, tallenna mitään. Forensiikka on vain maksullisissa paketeissa, ja laajempaan pakettiin päivitettäessä historia alkaa tyhjästä. Paketin forensiikkakiintiö on neljäsosa sen varmuuskopiotilan kiintiöstä ([Hinnat](/fi/pricing)).

Jos säilön lähtevä liikenne nousee selvästi sen oman tavanomaisen tason yläpuolelle, säilö siirtyy automaattisesti tasolle `full` 24 tunniksi ([Forensiikka: havaitseminen](/fi/docs/forensics-detection)).

## Kiintiö ja säilytys

Kun kiintiö on täynnä, vanhimmat tietueet poistetaan ensin. Uusimmat 7 päivää ovat lukittuja, eikä niitä koskaan poisteta. Jos pelkät lukitut tietueet ylittävät kiintiön, uudet erät hylätään, ja taso laskee tasolle `basic`, kun ennustettu tietomäärä ei mahtuisi. Omistajille ja ylläpitäjille ilmoitetaan, kun 80 prosenttia kiintiöstä on käytetty, kun taso laskee tasolle `basic` ja kun erä hylätään.

Ilmoitettuun poikkeamaan kuuluvat tietueet säilytetään 30 päivää poikkeaman sulkemisen jälkeen ([Poikkeamiin reagointi](/fi/docs/incident-response)).

## Eheys

Tietueet lähetetään erinä 30 sekunnin välein. Kone allekirjoittaa jokaisen erän ja ketjuttaa sen edelliseen, joten poistettu tai muokattu erä katkaisee ketjun. Kone voi lisätä tietueita, mutta ei voi korvata eikä poistaa niitä. Yhteyskatkon aikana erät odottavat paikallisesti. Päivittäiset auditointitiedostot ketjutetaan samalla tavalla.

`rdc forensics verify` ja tutkintasivun **Todenna näyttö** -painike laskevat ketjut uudelleen ja luettelevat jokaisen aukon ja muokkauksen.

## Mitä Rediacc voi lukea

Tilipalvelin lukee kohteet, portit, prosessien nimet, DNS-nimet, tavumäärät ja arkaluonteisten tiedostojen polut, koska aikajana ja havaitseminen tarvitsevat niitä. Saapuvien yhteyksien asiakasosoitteet tallennetaan katkaistuina ja poistetaan kokonaan 30 päivän kuluttua, ja ketju todentuu silti. Lähtevien yhteyksien kohteet säilyvät kokonaisina, koska ne ovat näyttöä.

Asiakas lukee tietueita tutkinnan kautta. Se vaatii maksullisen paketin, omistajan tai ylläpitäjän roolin ja äskettäisen uudelleentodennuksen. Jokainen katselu kirjataan auditointilokiin. Rediaccin tuki näkee forensiikkadataa vain määräaikaisella valtuutuksella, jonka asiakas myöntää. Käsittelyn ehdot ovat [tietojenkäsittelysopimuksessa](/fi/data-processing-agreement).

## Aiheeseen liittyvää

- [Forensiikka: havaitseminen](/fi/docs/forensics-detection)
- [Poikkeamiin reagointi](/fi/docs/incident-response)
- [Poikkeamaraportit](/fi/docs/incident-reports)
