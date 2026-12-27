---
title: "Migrering af Compose-filer"
description: "Tilpas en docker-compose.yml til et Rediacc-repository: værtsnetværk, tjenestenavne og automatisk binding."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: da
sourceHash: "c83e1490d45712ec"
---

# Migrering af Compose-filer

Hvert repository kører sin egen Docker-daemon, og hver af dets tjenester får sin egen adresse. En compose-fil, der er skrevet til almindelig Docker, skal have nogle få ting slettet, før den kører under `renet compose`, den kommando i Rediacc-agenten, der starter tjenesterne. Intet skal tilføjes.

`rdc repo import-check` viser de ændringer, en compose-fil kræver, kontrolleret mod de regler, et repository anvender. Se [Kontrollér appen først](/da/docs/migration#check-the-app-first).

## Før og efter

Traditionel fil:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Fil i repositoryet:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Hvad der ændres

1. **Fjern `ports:`-mappings.** Værtsnetværk ignorerer dem. Vil du gøre en tjeneste tilgængelig over HTTP, så tilføj labelen `rediacc.service_port`. Videresendelse af TCP og UDP bruger `rediacc.tcp_ports` og `rediacc.udp_ports`.
2. **Fjern `network_mode`.** `renet compose` sætter værtsnetværk på alle tjenester.
3. **Behold genstartspolitikkerne.** De håndteres automatisk, og stoppede containere genoprettes af en watchdog.
4. **Forbind via tjenestenavnet.** Hvert tjenestenavn giver den rigtige adresse inde i repositoryet, for eksempel `postgres` eller `redis`. Rå IP-adresser i forbindelsesstrenge, især dem, der er gemt i databaser eller konfigurationsfiler, bryder isolationen af forks. Navne giver den rigtige adresse i hver fork.
5. **Lad bindingen være.** En tjeneste kan lytte på `0.0.0.0` eller `localhost` og ender alligevel på sin egen adresse. Portkonflikter mellem repositories kan ikke forekomme.

En tjenestes adresse findes også som `{SERVICE}_IP`: tjenestenavnet med store bogstaver og bindestreger erstattet af understregninger. Tjenesten `listmonk-app` bliver til `LISTMONK_APP_IP`. Det er valgfrit at binde udtrykkeligt til den.

## Blokerede indstillinger

`privileged: true`, `pid: host`, `ipc: host` og bind mounts fra værten til systemstier afvises. Sæt ikke de labels, som `renet compose` indsætter, såsom `rediacc.service_ip`. De labels, der skal sættes manuelt, står under [Routing-labels](/da/docs/networking-labels).

## Kontrollér resultatet

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Opfører en tjeneste sig forkert, så kontrollér, at den er startet via `renet compose` og ikke `docker compose`.

## Relateret

- [Migreringsvejledning](/da/docs/migration)
- [Netværk for tjenester](/da/docs/services-networking) om tildeling af adresser
- [Netværk](/da/docs/networking) om ruter og domæner
- [Reglerne for Rediacc](/da/docs/rules-of-rediacc)
