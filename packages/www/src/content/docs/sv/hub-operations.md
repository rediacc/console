---
title: Drift av Hub
description: Övervaka Hub-miljöer med instrumentpanelen och granskningsloggen och rensa bort övergivna användardata.
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: sv
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Drift av Hub

Den här sidan tar upp det löpande arbetet med en Hub i drift: instrumentpanelen, granskningsloggen och rensning av övergivna användardata. Installationen beskrivs i [Hub](/sv/docs/hub).

## Instrumentpanel

Varje användare har en instrumentpanel på `/_hub/dashboard` på Hub-domänen. Den visar miljöer som körs med status och mall, länkar med ett klick till varje rutt, tidtagare för inaktivitet samt diskanvändning och antal containrar och avbildningar per användare. Statistiken uppdateras ungefär var 30:e sekund.

## Granskningslogg

Varje händelse för en container eller avbildning som en användare startar i sin egen daemon (create, start, stop, destroy, kill, pull, push) läggs till som en JSON-rad i `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Loggen fortsätter när en container tas bort och en ny skapas. Begränsa dess storlek med `logrotate`:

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

## Rensa övergivna data

Användarnas datarötter blir allt fler på värdar som körs länge. Förhandsgranska och ta sedan bort dem vars daemon är borta och som är äldre än gränsen (30 dagar som standard). Avbildningarna i dem tas också bort:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Vill du köra det varje dag schemalägger du det andra kommandot med värdens schemaläggare, till exempel cron. `--max-age` tar timmar, dagar eller veckor, till exempel `12h`, `30d` eller `2w`, men inte `0`.

## Stoppa en användares miljö

[Instrumentpanelen](#dashboard) har en **Stop**-knapp på varje miljö. Användarna stoppar sina egna. En administratör ser alla miljöer och kan stoppa var och en. När en miljö stoppas avslutas de processer som körs. Arbetsytan och hemmappen finns kvar, utom i [efemärt läge](/sv/docs/hub-configuration#ephemeral-mode).

Utse administratörer genom att sätta `HUB_ADMIN_USERS` i `hub/.env` till deras användarnamn, åtskilda med kommatecken, och starta om Hub på maskinen:

```bash
sudo systemctl restart rediacc-hub
```

Omstarten stoppar inte miljöerna, och användarna förblir inloggade.

Root kan också arbeta på Hub-maskinen, utan inloggning. Om Hub lyssnar på en annan port än 7112 lägger du till `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Att ta bort en användare hos leverantören får verkan vid nästa inloggning. `signout` avslutar åtkomsten direkt och stänger öppna terminaler, men miljön fortsätter att köras tills `stop` körs eller tidsgränsen för inaktivitet nås. Logga ut användaren före stoppet, eftersom nästa begäran från en inloggad användare startar miljön igen.

`HUB_ADMIN_USERS`, de tre kommandona och `--max-age` i dagar eller veckor kräver en Rediacc-agent som är nyare än 4.0.1. `rdc machine setup <machine>` uppdaterar den.

## Relaterat

- [Hub](/sv/docs/hub)
- [Konfiguration av Hub](/sv/docs/hub-configuration)
- [OAuth för Hub](/sv/docs/hub-oauth)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
