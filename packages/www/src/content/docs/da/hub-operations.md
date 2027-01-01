---
title: "Drift af Hub"
description: "Overvåg Hub-miljøer med dashboardet og revisionsloggen, og ryd op i forladte brugerdata."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: da
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Drift af Hub

Denne side handler om den løbende drift af en kørende Hub: dashboardet, revisionsloggen og oprydning i forladte brugerdata. Installationen er beskrevet i [Hub](/da/docs/hub).

## Dashboard

Hver bruger har et dashboard på `/_hub/dashboard` på Hub-domænet. Det viser kørende miljøer med status og skabelon, links med ét klik til hver rute, inaktivitetstimere samt diskforbrug og antal containere og images pr. bruger. Statistikken opdateres cirka hvert 30. sekund.

## Revisionslog

Hver brugerinitieret container- eller imagehændelse på en brugers daemon (create, start, stop, destroy, kill, pull, push) føjes som én JSON-linje til `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Loggen fortsætter, når en container fjernes og en ny oprettes. Begræns dens størrelse med `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Ryd op i forladte data

Brugernes data-roots hober sig op på værter, der har kørt længe. Se først en forhåndsvisning, og fjern derefter dem, hvis daemon er væk, og som er ældre end grænsen (30 dage som standard). De images, de indeholder, fjernes også:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Vil du køre det dagligt, så planlæg den anden kommando med værtens planlægger, for eksempel cron. `--max-age` tager timer, dage eller uger, såsom `12h`, `30d` eller `2w`, men ikke `0`.

## Stop en brugers miljø

[Dashboardet](#dashboard) har en **Stop**-knap ved hvert miljø. Brugerne stopper deres egne. En administrator ser alle miljøer og kan stoppe hvert enkelt. Når et miljø stoppes, afsluttes de kørende processer. Arbejdsområdet og hjemmemappen bliver liggende, undtagen i [flygtig tilstand](/da/docs/hub-configuration#ephemeral-mode).

Du udpeger administratorer ved at sætte `HUB_ADMIN_USERS` i `hub/.env` til deres brugernavne, adskilt af kommaer, og genstarte Hub på maskinen:

```bash
sudo systemctl restart rediacc-hub
```

Genstarten stopper ikke miljøerne, og brugerne forbliver logget ind.

Root kan også arbejde på Hubs maskine uden login. Når Hub lytter på en anden port end 7112, så tilføj `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Når en bruger fjernes hos udbyderen, får det virkning ved næste login. `signout` afslutter adgangen med det samme og lukker åbne terminaler, men miljøet kører videre indtil `stop` eller timeout ved inaktivitet. Log brugeren ud før stoppet, for den næste forespørgsel fra en bruger, der er logget ind, starter miljøet igen.

`HUB_ADMIN_USERS`, de tre kommandoer og `--max-age` i dage eller uger kræver en Rediacc-agent, der er nyere end 4.0.1. `rdc machine setup <machine>` opdaterer den.

## Relateret

- [Hub](/da/docs/hub)
- [Konfiguration af Hub](/da/docs/hub-configuration)
- [OAuth i Hub](/da/docs/hub-oauth)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
