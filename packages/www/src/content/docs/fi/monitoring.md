---
title: "Valvonta"
description: "Tarkista koneen kunto, säilöjen kunto, kontit, palvelut ja tallennustila ja aja diagnostiikka CLI:stä."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: fi
sourceHash: "3f198cf606092ff9"
---

# Valvonta

CLI ilmoittaa koneen, sen säilöjen, konttien ja palvelujen sekä paikallisen ympäristön kunnon. Jokainen tarkistus on vain lukeva ja palauttaa paluukoodin, joten samat komennot toimivat käsin ja CI:ssä.

## Koneen kunto

```bash
rdc machine health server-1
```

Raportti kattaa järjestelmäresurssit, kontit, systemd-palvelut, levyjen kunnon, säilöjen liitokset ja käytön, varmuuskopiot, lisenssit, vanhentuneet Rediacc-agentin prosessit, säilöjen kunnon ja välityspalvelimen varmenteet. Jokaisella havainnolla on koodi, vakavuus (`info`, `warning`, `error` tai `critical`), kohde ja tarkempi kuvaus. Havainnoissa, joihin on turvallinen korjaus, on lisäksi `fix`.

| Paluukoodi | Merkitys |
|---|---|
| `0` | Ei havaintoja |
| `1` | Varoitus |
| `2` | Virhe |
| `3` | Kriittinen: vikaantuva levy tai kontti tai palvelu uudelleenkäynnistyssilmukassa |

Lisää `--output json`, niin saat koko raportin, jossa on `findings` ja yksi `repo_health`-merkintä säilöä kohti.

Varmenteet, joiden vanhenemiseen on alle 21 päivää, aiheuttavat havainnon `cert.expiry.near` (varoitus, alle 7 päivän kohdalla virhe). Välityspalvelin uusii varmenteet 30 päivää etuajassa, joten hälytys tarkoittaa, että uusiminen on epäonnistunut jo päivien ajan. `acme.challenge.cname-shared` merkitsee DNS-tietueet, joiden takia uusimiset törmäävät toisiinsa. Molemmat korjaantuvat [korjaustoiminnolla](/fi/docs/monitoring-repair).

## Säilön kunto

Rediaccfile voi määritellä `health()`-funktion: paluukoodi `0` tarkoittaa kunnossa, `1` varoitusta ja `2` virhettä ([Palvelut](/fi/docs/services)).

```bash
rdc repo health my-app@server-1
```

Säilö, jossa ei ole `health()`-tarkistusta, tulostaa **no check** ja palauttaa paluukoodin `0`. Sitä ei koskaan ilmoiteta kunnossa olevaksi. Jos tarkistus aikakatkaistaan, lopetetaan väkisin tai ei tavoita konetta, tulos on virhe. `rdc machine health` ajaa jokaisen liitetyn säilön tarkistuksen ja sisällyttää huonoimman tason omaan paluukoodiinsa.

## Kontit, palvelut ja säilöt

`rdc machine status` näyttää jokaisen näkymän omalla valitsimellaan. Jokainen näkymä hyväksyy valitsimen `--output json`.

| Komento | Näyttää |
|---|---|
| `rdc machine status server-1` | Yleiskatsaus isäntäkoneeseen, muistiin, levyyn, tietovarastoon ja säilöihin |
| `rdc machine status server-1 --containers` | Konttien tila, kunto, suoritin, muisti ja omistava säilö |
| `rdc machine status server-1 --services` | systemd-yksiköt, tila ja uudelleenkäynnistysten määrä |
| `rdc machine status server-1 --repositories` | Koko, liitoksen tila, Docker-daemon, kontit ja levyn käyttö |

`--health-check` lisää aktiiviset konttitarkistukset. `--stability-check` merkitsee epäonnistuneet yksiköt ja yksiköt, joilla on yli 3 uudelleenkäynnistystä. `--search <text>` suodattaa säilöt nimen tai liitospolun mukaan.

## Tallennustilan kunto

`rdc machine status server-1 --storage-health` raportoi säilökohtaisesti kiintiön, varauksen, yksilöllisen ja jaetun datan sekä vapautettavissa olevan tilan ja lisäksi yhteenvedon varannosta. Katso [Tallennustilan kunto ja eheystarkistus](/fi/docs/monitoring-storage).

## Korjaus

`rdc machine repair` tekee kuntohavaintojen turvalliset korjaukset ja tarkistaa uudelleen. Luokat, huoltoikkunat, säilöjen korjaus ja ACME-ankkuri kuvataan sivulla [Valvonta: korjaaminen](/fi/docs/monitoring-repair).

## Diagnostiikka

```bash
rdc doctor
```

`rdc doctor` tarkistaa CLI:n, Node.js:n, Rediacc-agentin, Dockerin, aktiivisen konfiguraation, SSH-avaimen ja paikallisten virtuaalikoneiden tuen. Jokainen tarkistus ilmoittaa OK, Warning tai Error, ja paluukoodi on vastaavasti `0`, `1` tai `2`. Aja tämä ensimmäisenä, kun jokin epäonnistuu.

## Palvelujen valmius käyttöönoton aikana

`repo up` -komennon aikana palveluihin, jotka Docker ilmoittaa kunnossa oleviksi, luotetaan heti. Muita HTTP-palveluita kokeillaan TCP:llä enintään 15 sekuntia. Hitaasti käynnistyville palveluille määritetty [Dockerin kuntotarkistus](https://docs.docker.com/reference/dockerfile/#healthcheck) antaa käyttöönotolle selvän valmiussignaalin.

## Aiheeseen liittyvää

- [Valvonta: korjaaminen](/fi/docs/monitoring-repair)
- [Valvonta: tallennustilan kunto ja eheystarkistus](/fi/docs/monitoring-storage)
- [Vianmääritys](/fi/docs/troubleshooting)
- [Palvelut](/fi/docs/services)
- [SIEM-integraatio](/fi/docs/siem-integration)
