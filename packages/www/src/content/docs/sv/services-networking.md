---
title: "Tjänsternas nätverk"
description: "Hur tjänster får egna IP-adresser, hur containrar når varandra med namn och hur policyer för omstart fungerar."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: sv
sourceHash: "3cc17f5ccb1ce400"
---

# Tjänsternas nätverk

Varje repository får ett eget privat adressintervall, och varje tjänst får en egen adress i det. Tjänster i olika repositoryn kan använda samma portar utan konflikter och kan inte nå varandra. Hur tjänster exponeras genom den omvända proxyn beskrivs i [Nätverk](/sv/docs/networking).

## Tjänstekartan

`.rediacc.json` i repositoryts rot kopplar varje tjänstenamn till en **plats**, och varje plats är en adress i repositoryts intervall:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Filen behöver inte skrivas för hand. `rdc repo up` söker efter en compose-fil (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` eller `compose.yaml`) i varje katalog som har en Rediaccfile, lägger nya tjänster på nästa lediga plats och sparar resultatet.

Ett repository rymmer upp till 61 tjänster (platserna 0 till 60). En plats behåller sin adress så länge repositoryt finns, så ändra inte platstilldelningen efter driftsättningen.

Varje adress exporteras till Rediaccfile som `{SERVICE}_IP`, med namnet i versaler och bindestreck omvandlade till understreck: `listmonk-app` blir `LISTMONK_APP_IP`.

## Använda tjänsterna i compose

`renet compose`, kommandot som en Rediaccfile använder för att starta tjänster, ställer in värdnätverk för varje tjänst. Lägg inte till `network_mode: host` för hand. En tjänst kan binda `0.0.0.0` eller `localhost` och hamnar ändå på sin egen adress. Anslut till en annan tjänst med dess **tjänstenamn**, som alltid leder till rätt adress, även i forkar.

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

Lägg inte `${POSTGRES_IP}` i anslutningssträngar som sparas i databaser eller konfigurationsfiler. Då bakas en rå IP-adress in, isoleringen mellan forkar bryts och valideringen misslyckas.

Forkar får rutter under originalets underdomän, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Egna domäner hoppas över för forkar.

## Policyer för omstart

`restart: always`, `unless-stopped` och `on-failure` kan tryggt ligga kvar i compose. Rediacc ersätter dem med `restart: no` på containrarna som körs, så att Dockers egen omstart inte kan återuppta en container från ett inaktuellt tillstånd vid kontrollpunkt och återställning. Det ursprungliga värdet sparas i `.rediacc.json` under `services.<name>.restart_policy`, och en vakthund (watchdog) på maskinnivå startar om stoppade containrar enligt det.

- Vakthunden väntar 30 sekunder efter ett stopp, så att den inte motarbetar en operatör som just har kört `docker stop`.
- `on-failure` startar bara om efter en slutkod som inte är noll. Ett rent stopp (slutkod 0) är inget fel, och containern förblir stoppad.
- Containrar som stoppats avsiktligt för en kall säkerhetskopiering startas om efteråt, oavsett policy.
- `docker inspect` visar alltid `no`. Den sparade policyn i `.rediacc.json` är den verkliga avsikten.
- En inaktuell sparad policy rättas genom att köra `rdc repo up` igen, vilket återskapar containern.

## Bryggnätverk är avstängt

Ett repositorys Docker-daemon har inget bryggnätverk. Ett vanligt `docker run <image>` i ett repositoryskal startar, men containern har ingen DNS och ingen utgående åtkomst, eftersom den annars skulle kringgå isoleringen mellan repositoryn. Använd `renet compose` för tjänster. Vid tillfällig felsökning anger du `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Relaterat

- [Tjänster](/sv/docs/services)
- [Nätverk](/sv/docs/networking)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
