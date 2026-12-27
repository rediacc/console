---
title: "Verkkosäännöt"
description: "Palvelujen osoitteet, palvelujen nimet, reitit, porttien välitys ja tallennustila Rediacc-säilön sisällä."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: fi
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Verkkosäännöt

Jokaisella säilöllä on oma Docker-daemon ja oma yksityinen osoitealue, ja jokainen palvelu saa siltä yhden osoitteen. Nämä säännöt kuvaavat, miten palvelut löytävät toisensa, miten liikenne tavoittaa ne ulkopuolelta ja missä niiden tiedot sijaitsevat.

## Osoitteet ja eristys

- **Yksi osoite palvelua kohti.** Palvelut sitoutuvat osoitteeseen `0.0.0.0` tai `localhost`, ja kukin päätyy silti omaan osoitteeseensa. Sidonta osoitteeseen `${SERVICE_IP}` toimii yhä, mutta sitä ei vaadita.
- **Kuntotarkistukset** voivat käyttää osoitetta `localhost` tai `${SERVICE_IP}`.
- **Säilöjen välisiä porttiristiriitoja ei voi syntyä.**
- **Säilöt eivät tavoita toisiaan.** Yhteydet säilön oman alueen ulkopuolisiin osoitteisiin estetään. Haaraumakin on huomioitu: sen yhteydet emon osoitteisiin päätyvät haarauman omiin palveluihin, joten se lukee omaa tietokopiotaan eikä koskaan emon tietoja.
- **Pelkällä `docker run` -komennolla ei ole verkkoa.** Säilön daemon poistaa siltaverkon käytöstä, joten käsin käynnistetyllä kontilla ei ole verkkoyhteyttä. Käytä komentoa `renet compose` tai anna kertaluonteiselle kontille `--network host`.

## Palvelujen nimet

Palvelut yhdistävät toisiinsa compose-palvelun nimellä, esimerkiksi `db` tai `redis`. Jokainen nimi ratkeaa säilön sisällä oikeaan osoitteeseen. Dockerin omat DNS-nimet eivät toimi isäntäverkossa.

Älä tallenna `${DB_IP}`-arvoa tai pelkkiä osoitteita tiedostoihin tai tietokantoihin. Haarauma ohjaa uudelleen emonsa osoitteet, mutta vain yhden sukupolven: haarauman haaraumassa on yhä osoitteita, jotka eivät johda mihinkään. Nimet ratkeavat aina oikein.

## Reitit

Compose-palvelun nimi on reitin URL-osoitteen ensimmäinen osa.

| Säilö | URL-osoite |
|------------|-----|
| Alkuperäinen | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Haarauma | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Cloudflare-tunnuksen kanssa haaraumat käyttävät emon jokerimerkkivarmennetta eivätkä tarvitse uutta. Ilman tunnusta haarauman jokainen osoite saa [oman varmenteen](/fi/docs/networking-tls). Omat verkkotunnukset käyttävät Traefikin labeleita ja kuuluvat alkuperäiselle säilölle, joten ne eivät sovi haaraumille. Verkkotunnuksen ja TLS:n määritys on sivulla [Julkisen liikenteen määritys](/fi/docs/setup-infrastructure).

Välitä muut kuin HTTP-portit labeleilla:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Tallennustila

- Kaikki, mitä Docker tallentaa, myös levykuvat, nimetyt taltiot ja konttien kerrokset, on salatun säilön sisällä. Se varmuuskopioidaan ja haarautetaan säilön mukana.
- Selkeyden vuoksi suositellaan bind-liitoksia hakemiston `${REDIACC_WORKING_DIR}` alle. Myös nimetyt taltiot ovat turvallisia.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Tilannevedokset kattavat koko säilön, myös bind-liitetyt tiedot.
- Tietovarasto on kiinteän kokoinen varanto. `rdc machine status <machine> --system` näyttää vapaan tilan. Varannon suurentamisesta kerrotaan kohdassa [Kasvata tietovarastoa](/fi/docs/setup-datastore#grow-a-datastore).

## Aiheeseen liittyvää

- [Rediaccin säännöt](/fi/docs/rules-of-rediacc)
- [Verkko](/fi/docs/networking)
- [Palvelut](/fi/docs/services)
