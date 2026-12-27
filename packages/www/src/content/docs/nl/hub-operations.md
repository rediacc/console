---
title: "Beheer van de Hub"
description: "Bewaak Hub-omgevingen met het dashboard en het auditlogboek, en ruim achtergebleven gegevens per gebruiker op."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: nl
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Beheer van de Hub

Deze pagina behandelt het dagelijkse beheer van een draaiende Hub: het dashboard, het auditlogboek en het opruimen van achtergebleven gebruikersgegevens. Zie [Hub](/nl/docs/hub) voor de installatie.

## Dashboard

Elke gebruiker heeft een dashboard op `/_hub/dashboard` op het Hub-domein. Het toont de draaiende omgevingen met hun status en sjabloon, links met één klik naar elke route, timers voor inactiviteit en per gebruiker het schijfgebruik en het aantal containers en images. De statistieken worden ongeveer elke 30 seconden vernieuwd.

## Auditlogboek

Elke door een gebruiker gestarte container- of imagegebeurtenis op een daemon per gebruiker (create, start, stop, destroy, kill, pull, push) wordt als één JSON-regel toegevoegd aan `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Het logboek loopt door wanneer een container wordt verwijderd en een nieuwe wordt aangemaakt. Begrens de grootte met `logrotate`:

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

## Achtergebleven gegevens opruimen

Op hosts die lang draaien, stapelen de data-roots per gebruiker zich op. Bekijk eerst en verwijder daarna de data-roots waarvan de daemon weg is en die ouder zijn dan de drempel (standaard 30 dagen). De images daarin verdwijnen ook:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Wilt u dit dagelijks uitvoeren, plan dan de tweede opdracht in met de planner van de host, zoals cron. `--max-age` accepteert uren, dagen of weken, zoals `12h`, `30d` of `2w`, maar niet `0`.

## De omgeving van een gebruiker stoppen

Het [dashboard](#dashboard) heeft bij elke omgeving een knop **Stop**. Gebruikers stoppen hun eigen omgeving. Een beheerder ziet elke omgeving en kan elke omgeving stoppen. Stoppen beëindigt de draaiende processen. De werkruimte en de thuismap blijven bestaan, behalve in de [tijdelijke modus](/nl/docs/hub-configuration#ephemeral-mode).

Om beheerders aan te wijzen, zet u `HUB_ADMIN_USERS` in `hub/.env` op hun gebruikersnamen, gescheiden door komma's, en herstart u de Hub op de machine:

```bash
sudo systemctl restart rediacc-hub
```

De herstart stopt de omgevingen niet, en gebruikers blijven ingelogd.

Root kan ook op de machine van de Hub werken, zonder login. Luistert de Hub op een andere poort dan 7112, voeg dan `--port <port>` toe:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Een gebruiker verwijderen bij de provider werkt pas bij de volgende login. `signout` beëindigt de toegang meteen en sluit open terminals, maar de omgeving blijft draaien tot `stop` of tot de time-out bij inactiviteit. Log een gebruiker uit vóór het stoppen, want het volgende verzoek van een ingelogde gebruiker start de omgeving opnieuw.

`HUB_ADMIN_USERS`, de drie opdrachten en `--max-age` in dagen of weken vereisen een Rediacc-agent die nieuwer is dan 4.0.1. `rdc machine setup <machine>` werkt de agent bij.

## Gerelateerd

- [Hub](/nl/docs/hub)
- [Hub configureren](/nl/docs/hub-configuration)
- [Hub OAuth](/nl/docs/hub-oauth)
- [Back-up en herstel](/nl/docs/backup-restore)
