---
title: "Netværk for tjenester"
description: "Hvordan tjenester får egne IP-adresser, hvordan containere når hinanden ved navn, og hvordan genstartspolitikker opfører sig."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: da
sourceHash: "3cc17f5ccb1ce400"
---

# Netværk for tjenester

Hvert repository får sit eget private adresseinterval, og hver tjeneste får sin egen adresse i det. Tjenester i forskellige repositories kan bruge de samme porte uden konflikter og kan ikke nå hinanden. [Netværk](/da/docs/networking) beskriver, hvordan tjenester gøres tilgængelige gennem reverse proxyen.

## Tjenestekortet

`.rediacc.json` i repositoryets rod knytter hvert tjenestenavn til en **plads**, og hver plads er én adresse i repositoryets interval:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Filen behøver ikke at blive skrevet i hånden. `rdc repo up` gennemsøger hver mappe, der har en Rediaccfile, efter en compose-fil (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` eller `compose.yaml`), tilføjer nye tjenester på den næste ledige plads og gemmer resultatet.

Ét repository kan rumme op til 61 tjenester (plads 0 til 60). En plads beholder sin adresse i hele repositoryets levetid, så ændr ikke tildelingen af pladser efter udrulningen.

Hver adresse eksporteres til Rediaccfile som `{SERVICE}_IP` med navnet i store bogstaver og bindestreger lavet om til understreger: `listmonk-app` bliver til `LISTMONK_APP_IP`.

## Brug tjenesterne i compose

`renet compose`, den kommando, en Rediaccfile bruger til at starte tjenester, sætter host-netværk på alle tjenester. Tilføj ikke `network_mode: host` i hånden. En tjeneste kan binde til `0.0.0.0` eller `localhost` og ender stadig på sin egen adresse. Vil du forbinde til en anden tjeneste, så brug dens **tjenestenavn**, som oversættes til den rigtige adresse, også i forks.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Sæt ikke `${POSTGRES_IP}` ind i forbindelsesstrenge, der gemmes i databaser eller konfigurationsfiler. Så ligger der en fast IP-adresse i dataene. Det bryder isolationen af forks og får valideringen til at fejle.

Forks får ruter under det overordnede repositorys subdomæne, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Egne domæner springes over for forks.

## Genstartspolitikker

Det er sikkert at beholde `restart: always`, `unless-stopped` og `on-failure` i compose. Rediacc erstatter dem med `restart: no` på de kørende containere, så Dockers egen genstart ikke kan genoptage en container fra en forældet tilstand under checkpoint og gendannelse. Den oprindelige værdi gemmes i `.rediacc.json` under `services.<name>.restart_policy`, og en watchdog på maskinniveau genstarter stoppede containere i overensstemmelse med den.

- Watchdoggen venter 30 sekunder efter et stop, så den ikke modarbejder en operatør, der lige har kørt `docker stop`.
- `on-failure` genstarter kun efter en exitkode, der ikke er nul. Et rent stop (exit 0) er ikke en fejl, og containeren forbliver stoppet.
- Containere, der er stoppet med vilje for en kold sikkerhedskopi, genstartes bagefter, uanset deres politik.
- `docker inspect` viser altid `no`. Den gemte politik i `.rediacc.json` er den egentlige hensigt.
- En gemt politik, der er forældet, rettes ved at køre `rdc repo up` igen, som opretter containeren igen.

## Bridge-netværk er slået fra

Et repositorys Docker-daemon har intet bridge-netværk. En almindelig `docker run <image>` i en shell i repositoryet starter, men containeren har ingen DNS og ingen udgående adgang, fordi den ellers ville omgå isolationen mellem repositories. Brug `renet compose` til tjenester. Ved midlertidig fejlsøgning skal du angive `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Relateret

- [Tjenester](/da/docs/services)
- [Netværk](/da/docs/networking)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
