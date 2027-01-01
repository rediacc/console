---
title: Suorittajan pääsy ja koneiden kulkuluvat
description: Miten ihmiset ja komentopalvelu pääsevät koneille ja miten rajoitetaan osoitteet, joista SSH-avaimet saavat muodostaa yhteyden
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: fi
sourceHash: "2db6e84fc71217bb"
---

# Suorittajan pääsy ja koneiden kulkuluvat

Ihmiset ja komentopalvelu pääsevät koneille lyhytikäisillä kulkuluvilla, ja organisaatio voi rajoittaa verkko-osoitteet, joista kukin SSH-avain saa muodostaa yhteyden. Suoritusmalli kuvataan sivulla [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor).

## Koneiden kulkuluvat

Koneen kulkulupa on noin 8 tuntia voimassa oleva SSH-varmenne, jonka allekirjoittaa organisaation ylläpitäjien hallussa oleva varmentaja. Koneet luottavat varmentajaan, eivät yksittäisiin avaimiin. Poistettu jäsen menettää pääsyn koneille, kun kulkulupa vanhenee, tai heti hätäkatkaisulla.

## Tallenna isäntäkoneen identiteetti

Komentopalvelu yhdistää vain koneisiin, joiden isäntäavain on tallennettu. Muuttunut isäntäavain hylätään, kunnes ylläpitäjä vahvistaa uuden.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` näyttää luetut avaimet tallentamatta niitä. Verkkokonsoli tarjoaa saman vaiheen ja näyttää sormenjäljen vahvistettavaksi.

## Rajoita lähdeosoitteet

Konfiguraation `access`-osiossa on SSH-avaimille sallitut IPv4- ja IPv6-alueet, jotka asetetaan koko konfiguraatiolle, avainkohtaisesti tai konekohtaisesti. Kone hyväksyy avaimen silloin vain niistä osoitteista, joista sen suorittaja yhdistää.

1. Rekisteröi avain Rediaccin ylläpitämän suorittajan osoitealueilla:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Nämä kaksi aluetta ovat Rediaccin ylläpitämän suorittajan havaittuja lähtevän liikenteen osoitealueita, eivät julkaistu luettelo, joten ne voivat muuttua.

2. Määritä avain koneelle:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` ja `--clear-ranges` muuttavat kyseisen koneen alueita.

3. Esikatsele ja kirjoita sitten pääsyrivit koneelle:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Lue voimassa olevat rivit komennolla `rdc machine access show <machine>`.

`machine setup` lisää pääsyrivit uudelleen, joten uudelleen rakennettu kone saa rajoituksensa takaisin.

## Hylätyt siirrot

| Virhe | Merkitys | Toimenpide |
|---|---|---|
| `ACCESS_LOCKOUT` | Siirto lukitsisi nykyisen SSH-istunnon ulos, koska sen osoite on käytössä olevan avaimen alueiden ulkopuolella. Mitään ei kirjoiteta. | Lisää nykyinen osoite alueisiin tai tee siirto sallitusta osoitteesta |
| `ACCESS_FILE_CHANGED` | Tiedosto muuttui koneella sillä välin. Mitään ei otettu käyttöön. | Yritä siirtoa uudelleen |

## Aiheeseen liittyvää

- [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor)
- [Turvallisuusmalli](/fi/docs/security-model)
- [Verkkokonsoli](/fi/docs/web-console)
