---
title: "Reglerne for Rediacc"
description: "De konventioner, en applikation skal følge for at køre i et Rediacc-repository: Rediaccfile, compose, udrulning og almindelige fejl."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: da
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Reglerne for Rediacc

Hvert repository kører i et isoleret miljø med sin egen Docker-daemon, et krypteret volumen og sit eget adresseområde. En applikation, der følger reglerne på denne side, virker uændret der. Netværk, lagring, live-migrering og sikkerhed har deres egne sider.

## Rediaccfile

- Hvert repository skal have en `Rediaccfile`, et bash-script med livscyklusfunktioner.
- `up()` starter tjenesterne, og `down()` stopper dem. `info()` er valgfri og rapporterer status.
- Filen indlæses med source, så den kan bruge både shellvariabler og miljøvariabler.

| Variabel | Beskrivelse |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Roden af det monterede repository |
| `REDIACC_NETWORK_ID` | Identifikator for repositoryets isolerede miljø |
| `REDIACC_REPOSITORY` | Repositoryets GUID |
| `{SVCNAME}_IP` | Adressen på en tjeneste, med tjenestens navn i store bogstaver |

Minimalt eksempel:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Brug `renet compose`, aldrig `docker compose`.** Det er kommandoen i Rediacc-agenten på maskinen, og den anvender netværksisolering, værtsnetværk, adresser pr. tjeneste og labels på tjenester.
- **Angiv ikke `network_mode`.** Værtsnetværk gennemtvinges på alle tjenester.
- **Angiv ikke de labels, som `renet compose` indsætter**, såsom `rediacc.service_ip`. De labels, der skal angives manuelt, står under [Routing-labels](/da/docs/networking-labels).
- **`ports:`-mappings ignoreres.** Tilføj `rediacc.service_port` for at få en HTTP-rute (en tjeneste uden den label får ingen) og `rediacc.tcp_ports` eller `rediacc.udp_ports` for at videresende andre porte.
- **Start ikke tjenester med almindelig `docker run`.** Sådan en container fjernes, når maskinen genstartes, eller repositoryet stoppes, sammen med alt det, den har skrevet uden for et Docker-volumen. Compose-tjenester, som `up()` starter, oprettes igen ved næste start.
- **Genstartspolitikker er sikre.** De styres automatisk, og stoppede containere startes igen.
- **Farlige indstillinger afvises.** `privileged: true`, `pid: host`, `ipc: host` og bind mounts fra værten til systemstier mislykkes, både i compose og på Docker-API'et.

Inde i hver container indeholder `SERVICE_IP` containerens egen adresse og `REDIACC_NETWORK_ID` identifikatoren for repositoryets miljø.

## Udrulning

| Kommando | Virkning |
|---------|--------|
| `rdc repo up` | Monterer volumenet ved behov og kører derefter `up()` |
| `rdc repo down` | Kører `down()`; `--unmount` stopper også appens Docker og låser volumenet |
| `rdc repo fork` | Opretter en isoleret kopi med sit eget GUID og miljø, klar på få sekunder uanset størrelsen, fordi den deler uændrede data med originalen |
| `rdc repo promote <fork>` | Erstatter originalens data med forkens og bevarer dens identitet; de gamle data bevares i en backupfork, og `promote` på den ruller ændringen tilbage |

Efter en udrulning udskriver `repo up` og `repo fork --up` URL-mønstret for hver tjeneste med labelen `rediacc.service_port`. Ruterne bliver aktive få sekunder senere. En advarsel om ”Proxy is not running” i udviklingsmiljøer er kun til orientering.

At forfremme en testet fork er den sikre vej til en opgradering: Lav en fork, opgrader den, kontrollér den, og forfrem den så.

## Almindelige fejl

| Fejl | Gør i stedet |
|---------|---------|
| `docker compose` i Rediaccfile | `renet compose` |
| `privileged: true` | Ikke nødvendigt. En tjeneste beder om enkelte capabilities med en [label eller `cap_add`](/da/docs/services-privileges#capability-labels) |
| Rå IP-adresser i gemt konfiguration | Tjenestenavne, som giver den rigtige adresse i alle forks |
| `rdc term connect -c` for at komme uden om en kommando, der fejler | Rapportér fejlen med `rdc feedback report` |
| Rester efter en sletning på den gamle måde | `rdc machine prune <machine>` |

## Relateret

- [Regler for netværk](/da/docs/rules-of-rediacc-networking) for adresser, ruter og lagring
- [Regler for live-migrering](/da/docs/rules-of-rediacc-criu) for checkpoint og gendannelse
- [Sikkerhedsregler](/da/docs/rules-of-rediacc-security) for kryptering, sandbox og værtspolitikker
- [Tjenester](/da/docs/services)
- [Migreringsvejledning](/da/docs/migration)
