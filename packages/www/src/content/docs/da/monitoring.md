---
title: "Overvågning"
description: "Kontrollér maskinens sundhed, repositories, containere, tjenester og lagerplads, og kør diagnostik fra CLI'en."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: da
sourceHash: "3f198cf606092ff9"
---

# Overvågning

CLI'en rapporterer sundheden for en maskine, dens repositories, containere og tjenester samt det lokale miljø. Hver kontrol læser kun og returnerer en exitkode, så de samme kommandoer virker manuelt og i CI.

## Maskinens sundhed

```bash
rdc machine health server-1
```

Rapporten dækker systemressourcer, containere, systemd-tjenester, diskenes sundhed, monterede repositories og forbrug, sikkerhedskopier, licenser, forældede Rediacc-agentprocesser, repositoryernes sundhed og proxycertifikater. Hvert fund har en kode, en alvorlighed (`info`, `warning`, `error` eller `critical`), et emne og en detalje. Fund med en sikker rettelse har også en `fix`.

| Exitkode | Betydning |
|---|---|
| `0` | Ingen fund |
| `1` | Advarsel |
| `2` | Fejl |
| `3` | Kritisk: en disk, der er ved at fejle, eller en container eller tjeneste i en genstartsløkke |

Tilføj `--output json` for at få den fulde rapport, herunder `findings` og én `repo_health`-post pr. repository.

Certifikater med mindre end 21 dage til udløb giver `cert.expiry.near` (en advarsel, og under 7 dage en fejl). Proxyen fornyer 30 dage i forvejen, så en alarm betyder, at fornyelsen har fejlet i flere dage. `acme.challenge.cname-shared` markerer DNS-poster, der får fornyelser til at kollidere. Begge dele rettes med [reparation](/da/docs/monitoring-repair).

## Repositoryernes sundhed

En Rediaccfile kan definere en `health()`-funktion: exitkode `0` er ok, `1` en advarsel og `2` en fejl ([Tjenester](/da/docs/services)).

```bash
rdc repo health my-app@server-1
```

Et repository uden en `health()`-kontrol udskriver **no check** og afslutter med `0`; det rapporteres aldrig som sundt. En kontrol, der får timeout, bliver afbrudt eller ikke kan nå maskinen, er en fejl. `rdc machine health` kører kontrollen for hvert monteret repository og lader det værste niveau indgå i sin egen exitkode.

## Containere, tjenester og repositories

`rdc machine status` har ét flag pr. visning. Hver visning accepterer `--output json`.

| Kommando | Viser |
|---|---|
| `rdc machine status server-1` | Oversigt over værten, hukommelse, disk, datastore og hvert repository |
| `rdc machine status server-1 --containers` | Containernes tilstand, sundhed, CPU, hukommelse og det repository, de hører til |
| `rdc machine status server-1 --services` | systemd-enheder, tilstand og antal genstarter |
| `rdc machine status server-1 --repositories` | Størrelse, monteringstilstand, Docker-daemon, containere og diskforbrug |

`--health-check` tilføjer aktive kontroller af containere. `--stability-check` markerer fejlede enheder og enheder med mere end 3 genstarter. `--search <text>` filtrerer repositories efter navn eller monteringssti.

## Lagerpladsens sundhed

`rdc machine status server-1 --storage-health` rapporterer kvote, allokering, unikke og delte data og plads, der kan frigøres, pr. repository samt en opsummering af puljen. Se [Lagerpladsens tilstand og scrub](/da/docs/monitoring-storage).

## Reparation

`rdc machine repair` anvender de sikre rettelser til sundhedsfund og kontrollerer igen. Klasser, vedligeholdelsesvinduer, reparation af repositories og ACME-ankeret beskrives i [Reparation](/da/docs/monitoring-repair).

## Diagnostik

```bash
rdc doctor
```

`rdc doctor` kontrollerer CLI'en, Node.js, Rediacc-agenten, Docker, den aktive konfiguration, SSH-nøglen og understøttelsen af lokale virtuelle maskiner. Hver kontrol melder OK, Warning eller Error, og exitkoden er tilsvarende `0`, `1` eller `2`. Start med den, når noget fejler.

## Tjenesters parathed under udrulning

Under `repo up` regnes tjenester, som Docker melder sunde, straks som klar. Andre HTTP-tjenester afprøves over TCP i op til 15 sekunder. Et [Docker-sundhedstjek](https://docs.docker.com/reference/dockerfile/#healthcheck) på tjenester, der starter langsomt, giver udrulningen et klart signal om, at de er klar.

## Relateret

- [Overvågning: reparation](/da/docs/monitoring-repair)
- [Overvågning: lagerpladsens tilstand og scrub](/da/docs/monitoring-storage)
- [Fejlfinding](/da/docs/troubleshooting)
- [Tjenester](/da/docs/services)
- [SIEM-integration](/da/docs/siem-integration)
