---
title: "Palvelinviite"
description: "Missä säilöjen tiedostot ovat, mitkä taustapalvelut pitävät säilöt käynnissä ja arkiset tehtävät Rediacc-palvelimella."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: fi
sourceHash: "8a22892414c7dfef"
---

# Palvelinviite

Tällä sivulla kerrotaan, mitä Rediacc-palvelin tarjoaa silloin, kun tehtävä vaatii enemmän kuin arkiset `rdc`-komennot: missä säilöjen tiedostot ovat, mikä pitää säilöt käynnissä ja miten tavalliset tehtävät tehdään. Suurin osa työstä tehdään työasemalta `rdc`-työkalulla. Kokonaisrakenne kuvataan sivulla [Arkkitehtuuri](/fi/docs/architecture) ja Rediaccin kaksi osaa sivulla [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent).

## Hakemistorakenne

Tietovarasto sisältää koneen kaikki säilöt, oletuksena hakemistossa `/mnt/rediacc`. Säilön tiedostoja voi lukea vain sen ollessa liitettynä, ja komennolla `rdc term connect my-app` avattu komentotulkki käynnistyy sen sisällä. Jokaisella palvelulla on oma hakemistonsa:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Myös Docker-levykuvat, taltiot ja konttien tiedot tallennetaan säilön sisään, joten ne salataan sen mukana ja kulkevat sen mukana varmuuskopioissa ja haaraumissa.

## Systemd-palvelut

Rediacc-agentti toimii koneella taustapalveluina eikä vaadi huomiota normaalikäytössä. Nämä palvelut:

- Ajavat yhtä eristettyä Docker-daemonia kutakin liitettyä säilöä kohti.
- Pitävät käänteisen välityspalvelimen reitit ajan tasalla käynnissä olevien konttien kanssa.
- Liittävät automaattikäynnistyvät säilöt koneen käynnistyessä ja käynnistävät muutaman minuutin välein uudelleen jokaisen kaatuneen automaattikäynnistyvän säilön.

`rdc machine status server-1` näyttää ne, ja `rdc machine health server-1` ilmoittaa palvelusta, joka ei ole käynnissä. Päivityksen jälkeen `rdc machine restart-services server-1` siirtää ne uuteen versioon. Katso [Automaattikäynnistys](/fi/docs/services-autostart).

## Tavallisia tehtäviä

### Aja komento kontissa

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Luo palvelut uudelleen asetusmuutoksen jälkeen

Aja `rdc repo up` uudelleen työasemalta:

```bash
rdc repo up my-app
```

Muuttuneet kontit luodaan uudelleen. Säilön komentotulkissa `renet compose -- up -d`, joka ajetaan `docker-compose.yml`-tiedoston sisältävässä hakemistossa, tekee saman yhdelle palvelulle.

### Selvitä, mikä daemon ajaa konttia

```bash
rdc machine status server-1
```

Raportissa luetellaan jokainen säilö kontteineen. `rdc repo status my-app` rajaa sen yhteen säilöön.

### Luo ja käynnistä säilö

1. Luo säilö. Säilöt salataan oletuksena:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Lisää säilöön `docker-compose.yml` ja `Rediaccfile`.
3. Käynnistä se:

   ```bash
   rdc repo up my-app
   ```

## Vinkkejä

- Aja compose siinä hakemistossa, jossa `docker-compose.yml` on.
- Älä koskaan muuta palvelun osoitepaikkaa (slot) tiedostossa `.rediacc.json` käyttöönoton jälkeen.
- Aja silloin tällöin `rdc machine prune server-1 --dry-run`, niin löydät ylimääräiset resurssit.
- Ota varmuuskopion tilannevedos ennen riskialttiita muutoksia (`rdc backup snapshot`).
- Jos säilön salasana katoaa, sen tiedot menetetään.

## Aiheeseen liittyvää

- [Palvelinviite: komennot](/fi/docs/server-reference-commands)
- [Palvelinviite: tallennustila](/fi/docs/server-reference-storage)
- [Verkko](/fi/docs/networking)
- [Hub](/fi/docs/hub)
