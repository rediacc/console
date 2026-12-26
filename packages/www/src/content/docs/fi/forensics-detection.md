---
title: "Forensiikka: havaitseminen"
description: "Miten forensiikka merkitsee poikkeavan liikenteen, vaihtaa säilön täyteen tallennukseen ja hälyttää omistajat ja ylläpitäjät."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: fi
sourceHash: "1863590d94209bbb"
---

# Forensiikka: havaitseminen

Pelkkä tallennus näyttää, mitä tapahtui, vasta kun joku katsoo. Havaitseminen tarkastelee tietueita sitä mukaa kuin ne saapuvat, joten säilö, joka alkaa siirtää tietoja ulos, merkitään tapahtuman ollessa käynnissä. Jokaista säilöä verrataan sen omaan historiaan, ei koskaan kaikille yhteiseen kiinteään kynnysarvoon. Havaitseminen on suunnitteilla eikä vielä saatavilla Rediaccin ylläpitämillä tileillä.

## Piikkilaukaisin

Jokaisella tallennustasolla laukaisin seuraa lähteviä tavuja minuutissa. Kun yhden minuutin määrä nousee yli kymmenkertaiseksi säilön omaan liukuvaan keskiarvoon nähden ja yli 50 MiB:n, säilö siirtyy `full`-tallennukseen 24 tunniksi. Laukaisin tarvitsee ensin 24 tunnin tarkkailujakson. Laukaisun aiheuttanut minuutti ei vaikuta keskiarvoon, joten yksi tietovuoto ei voi nostaa perustasoa, jonka pitäisi paljastaa seuraava.

Laukaisin toimii koneella, joten se reagoi heti, myös ilman verkkoyhteyttä.

## Palvelinpuolen tunnistimet

Tilipalvelin ajaa omia tunnistimiaan saapuville tietueille, joten havaitseminen toimii, vaikka kone olisi murrettu. Mikään kielimalli ei lue yksittäisiä tietueita.

| Tunnistin | Etsii |
|---|---|
| Viikon tuntien perustasot | Tavuja, yhteyksiä, kohteita, DNS-nimiä ja prosesseja, jotka poikkeavat säilön tavallisesta rytmistä kyseisellä tunnilla |
| Uudet liikennevirrat | Liikennevirran, joka ei muistuta aiemmin nähtyjä |
| Poikkeavat erät | Poikkeavaksi pisteytetyn liikennevirtojen erän sekä pisteytykseen vaikuttaneet piirteet |
| Ensimmäinen havainto | Prosessin, joka avaa arkaluonteisen tiedoston, jota se ei ole ennen avannut |

Jokaisessa löydöksessä luetellaan sen tuottaneet syyt, ja selitys muodostetaan näistä syistä.

## Hälytykset

Löydöksestä syntyy portaalin ilmoitus ja sähköposti omistajille, ylläpitäjille ja tietoturvayhteyshenkilölle. Verkkoyhteydettömän koneen löydös vaihtaa kyseisen koneen säilön `full`-tasolle ja toimitetaan, kun yhteys palaa, alkuperäisellä havaitsemisajalla.

## Tunnistimien päivitykset

Tunnistimien parametrit toimitetaan allekirjoitettuina paketteina, ja allekirjoittamaton tai vanhempi paketti hylätään. Verkosta eristetyt asennukset saavat saman allekirjoitetun paketin komennolla `rdc server bundle`, ellei valitsinta `--no-models` anneta.

## Seuraavat vaiheet

1. Avaa säilöstä tutkinta, niin näet merkityt liikennevirrat aikajanalla.
2. Ilmoita tietoturvapoikkeama, jotta todisteet jäädytetään ([Poikkeamiin reagointi](/fi/docs/incident-response)).

## Aiheeseen liittyvää

- [Forensiikka](/fi/docs/forensics)
- [Poikkeamiin reagointi](/fi/docs/incident-response)
