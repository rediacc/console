---
title: "Poikkeamiin reagointi: tutki, ilmoita ja säilytä näyttö"
description: "Avaa säilöä tai konetta koskeva tutkinta, todenna näyttö, ilmoita poikkeama, jolloin näyttö jäädytetään ja 24 tunnin ja 72 tunnin määräajat alkavat, ja vie se rdc:llä."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: fi
sourceHash: "6d60d39c552007d6"
---

# Poikkeamiin reagointi

Tämä työnkulku koskee poikkeamaa asiakkaan omissa säilöissä. Se lukee tietueet, jotka kuvataan sivulla [Forensiikka](/fi/docs/forensics). Rediaccin ylläpitämillä tileillä nämä tietueet ovat suunnitteilla eivätkä vielä saatavilla. Rediaccin omien järjestelmien poikkeamat käsitellään sivun [Tietoturvapoikkeamien käsittely](/fi/docs/security-incident-response) mukaan.

## Käyttöoikeus

Tutkinta edellyttää maksullista pakettia ja omistajan tai ylläpitäjän roolia. Tutkinnan avaaminen edellyttää tuoretta uudelleentodennusta. Sen jälkeen tutkinta on avoinna 60 minuuttia. Jokainen katselu kirjataan auditointilokiin. Rediaccin tuki näkee tiedot vain asiakkaan myöntämän valtuutuksen nojalla, joka kestää enintään 7 päivää ja jonka voi mitätöidä milloin tahansa.

CLI:n lukutoiminnot vaativat käyttöalueen `forensics:read`, ja ilmoittaminen ja sulkeminen vaativat käyttöalueen `incident:manage`. Omistajat ja ylläpitäjät saavat molemmat, kun pyyntö on hyväksytty selaimessa portaalin korotetussa istunnossa.

## Lue aikajana

Portaalin **Tutki** kysyy ensin sovellusta tai palvelinta sekä aikaväliä. Luettelossa on merkitty ne, jotka eivät ole lähettäneet merkintöjä. Sovelluksen sivulla ja palvelimen sivulla on **Tutki**-painike, joka vie suoraan niiden aikajanalle.

Tutki-sivu yhdistää yhden säilön tai koneen auditointitapahtumat, ajot, verkkovirrat, tiedostojen avaukset ja poikkeavuudet aikajanaksi enintään 31 päivän ajalta. Jakso, jolta näyttöä ei ole, näkyy aukkorivinä, jossa mainitaan kone ja syy. Samat tiedot saa CLI:stä:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

Valitsimille `--since` ja `--until` annetaan ISO 8601 -ajanhetki tai nykyhetkestä taaksepäin laskettu jakso, kuten `90m`, `24h` tai `7d`. Oletusikkuna on viimeiset 24 tuntia.

## Todenna näyttö

**Todenna näyttö** laskee ikkunan tiivisteketjut uudelleen selaimessa ja luettelee jokaisen aukon ja muokkauksen. Yli 2 GiB:n näyttö on selaimelle liian suuri, joten todenna se hakemistosta:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Komento päättyy arvolla `1`, kun se löytää aukon tai muokkauksen. `--machine-key` antaa 64 merkin koneavaimen hakemiston ulkopuolelta, ja sen voi toistaa.

## Ilmoita poikkeama

Ilmoittaminen jäädyttää näytön: poikkeama kirjataan ikkunoineen, ilmoittajineen ja tietoon tulon aikoineen, ikkuna suojataan poistamiselta, säilöstä tehdään tilannevedokseksi haarauma, jonka tunniste on `incident-<id>` ja tallennus vaihtuu tilaan `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Kolme määräaikaa alkaa siitä, kun poikkeama tuli tietoon. Tämän ajan voi asettaa ilmoittamista aiemmaksi mutta ei koskaan myöhemmäksi:

| Määräaika | Päättyy |
|---|---|
| Ennakkovaroitus | 24 tuntia tietoon tulosta |
| Ilmoitus | 72 tuntia tietoon tulosta |
| Loppuraportti | Yksi kalenterikuukausi ilmoituksesta |

`rdc incident status [id]` näyttää jokaisen määräajan tilan: odottaa, määräaika 6 tunnin sisällä, myöhässä tai tehty.

Jos koneella tehtävä vaihe epäonnistuu, tietue säilyy, ja komento päättyy arvolla `1` ja nimeää komennon, joka toistaa vain epäonnistuneet vaiheet:

```bash
rdc incident declare mail --resume <id>
```

`--resume` säilyttää alkuperäisen ikkunan ja tietoon tulon ajan, joten sen kanssa ei voi käyttää valitsimia `--since`, `--until` ja `--aware-at`.

## Vie näyttö

```bash
rdc incident export <id> --out ./incident-evidence
```

Vienti sisältää poikkeamatietueen, aikajanan ja raa'at näyttötiedostot. Ketjut todennetaan samalla, ja tulos on tiedostossa `verification.json`. Komento päättyy arvolla `1`, kun näytössä on aukko tai muokkaus. Valitsimella `--stage` se kirjoittaa sen sijaan allekirjoitetun raportin ([Poikkeamaraportit](/fi/docs/incident-reports)).

## Sulje poikkeama

```bash
rdc incident close <id>
```

Näytön poistosuoja päättyy 30 päivää sulkemisen jälkeen.

## Aiheeseen liittyvää

- [Forensiikka](/fi/docs/forensics)
- [Poikkeamaraportit](/fi/docs/incident-reports)
- [Tietoturvapoikkeamien käsittely](/fi/docs/security-incident-response)
