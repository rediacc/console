---
title: "Tietoturvatiedotteet: tarkistukset ja korjaukset"
description: "Altistumistarkistus ja agentin tarjoamat korjaustavat säilölle, jota asia koskee, mitä kukin tekee tiedoille ja mitä kysytään ennen harjoitushaaraumaa."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: fi
sourceHash: "3d13867263b71051"
---

# Tietoturvatiedotteet: tarkistukset ja korjaukset

Altistumistarkistus kertoo, koskeeko tiedote säilöä. Alla olevat tavat ovat säilölle määritellyt korjaukset, ja jokaisen kohdalla kerrotaan tietojen menetys. Niitä agentissa tarjoava kysymyskortti ja tiimin ylläpitäjän antama korjauksen hyväksyntä ([Tietoturvatiedotteet](/fi/docs/security-advisories#approvals)) ovat suunnitteilla eivätkä vielä käytössä: tällä hetkellä korjaustapa toteutetaan sen nimeämillä `rdc`-komennoilla.

## Altistumistarkistus

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Tarkistus ajaa tiedotteen testin kontteja vastaan kutsumatta tekoälymallia. Testi lukee version, ympäristömuuttujan arvon, konfiguraatiosta löytyvän osuman tai kontin altistuksen käyttäen vain sallittujen luettelossa olevia ohjelmia, ja sen allekirjoitus todennetaan ensin. Jokainen kontti saa yhden tuloksen.

| Tulos | Merkitys |
|---|---|
| Altis | Haavoittuva ja tavoitettavissa |
| Haavoittuva, ei tavoitettavissa | Haavoittuva mutta ei tavoitettavissa |
| Ei haavoittuva | Asia ei koske sitä |
| Tuntematon | Ei voitu lukea; ei koskaan tulkita turvalliseksi |

Komento päättyy koodiin `1`, kun säilöä ei voitu lukea.

## Korjaustavat

| Tapa | Mitä tapahtuu | Tietojen menetys |
|---|---|---|
| Harjoittele haaraumassa ja korjaa sitten paikallaan | Korjaus ajetaan ensin haaraumassa, sitten säilössä tilannevedoksen jälkeen. Suositeltu | Ei mitään, jos korjaus onnistuu. Edelliseen palaaminen hävittää myöhemmät kirjoitukset |
| Paikallaan tilannevedoksen kanssa | Ota tilannevedos, tee korjaus, todenna. Korjausversioiden päivityksiin | Edelliseen palaaminen hävittää myöhemmät kirjoitukset |
| Korjaa haaraumassa ja ylennä | Haarauma ylennetään ja vanhat tiedot säilytetään varahaaraumana | Haarautuksen ja ylennyksen väliset kirjoitukset |
| Ylennys ja kirjoitusten jäädytys | Kirjoitukset jäädytetään, viimeinen haarauma korjataan ja ylennetään, sitten kirjoitukset jatkuvat | Ei mitään. Käyttökatko kestää jäädytyksen ajan |
| Ylennys, johon myöhemmät muutokset yhdistetään | Haarautuksen jälkeiset muutokset yhdistetään ennen ylennystä | Mahdollinen, koska yhdistäminen toimii tiedostotasolla. Ei säilöille, joissa on tietokantataltioita; mikään ei vielä valvo tätä |
| Blue-green reitin vaihdolla | Liikenne vaihdetaan korjattuun haaraumaan, ja sen voi vaihtaa heti takaisin | Kirjoitukset, joita haarauma ei nähnyt |
| Canary | Painotettu osuus liikenteestä ohjataan ensin korjattuun levykuvaan. Vain klusterisäilöille | Ei mitään |
| Varmuuskopio ensin | Varmuuskopioi, korjaa paikallaan, palauta jos korjaus epäonnistuu | Palautus hävittää myöhemmät kirjoitukset |
| Lievennys ilman päivitystä | Konfiguraatiomuutos poistaa laukaisevan tekijän | Saatavuus, ei tiedot |
| Ohita, lykkää tai hyväksy riski | Tapauksen tila muutetaan perustelun kanssa | Ei mitään |

## Ennen harjoitushaaraumaa

Suunnitteilla: agentti kysyy ennen harjoitushaaraumaa kaksi kysymystä suositellen suppeinta vaihtoehtoa ja näyttää korjauskehotteensa keskustelussa vain luettavana tekstinä ”Kehote Rediaccilta, versio N”. Siihen asti molemmat asetetaan käsin:

1. Haarauman **lähtevä verkkoliikenne**: uusi haarauma saa arvon `registry`, joten haarauma itse ei tavoita mitään ulkopuolista ja vain sen Docker-daemon lataa levykuvia. Haarauma itse voi silti selvittää nimiä koneensa nimipalvelimien kautta, ja `none` lopettaa senkin. `rdc repo policy set <fork> --egress` asettaa arvon `none`, `registry`, `open` tai isäntäluettelon (haarauma tavoittaa luetellut isännät), katso [Haarauman lähtevä liikenne](/fi/docs/repositories-limits#fork-egress).
2. **Tietojen liitos**: `rdc repo fork --read-only` ajaa haarauman kontit vain luku -näkymässä sen tietoihin.

## Valinta

- Suosi harjoittelua, kun säilössä on tietoja, joita ei voi rakentaa uudelleen.
- Jäädytä kirjoitukset, kun yhtään kirjoitusta ei saa menettää ja lyhyt käyttökatko on hyväksyttävä.
- Käytä lievennystä, kun korjattua versiota ei vielä ole.

## Aiheeseen liittyvää

- [Tietoturvatiedotteet](/fi/docs/security-advisories)
- [Haaraumat](/fi/docs/repositories)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
