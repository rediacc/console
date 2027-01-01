---
title: Ontwikkelomgevingen die binnen seconden klaarstaan
description: Fork binnen seconden een productierepository naar een geïsoleerde wegwerpomgeving voor ontwikkeling, met dezelfde gegevens en diensten.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: nl
sourceHash: "18f994c9e44e7db7"
---

# Ontwikkelomgevingen die binnen seconden klaarstaan

Stagingomgevingen gaan van de productie afwijken door handmatige wijzigingen, verschillende versies en verouderde gegevens. Een [fork](/nl/docs/repositories) voorkomt dat: het is een kopie van een repository die ongewijzigde gegevens met haar bron deelt. De omgeving start dus binnen seconden met de echte gegevens en de echte dienstdefinities, en neemt bijna geen extra schijfruimte in tot ze gaat afwijken.

> Deze pagina beschrijft een toepassing, geen praktijkvoorbeeld van een klant.

## Wat een fork een ontwikkelaar oplevert

- **Gelijk aan productie.** De fork heeft de bestanden, databases en compose-definities van de bovenliggende repository op het moment van forken.
- **Snelheid.** Forken duurt ongeveer even lang voor een repository van 1 GB als voor een van 100 GB. `--up` koppelt de repository aan en start de diensten in dezelfde stap.
- **Isolatie.** De fork heeft een eigen Docker-daemon en eigen privéadressen. Werk in de fork kan de bovenliggende repository niet raken.
- **Lage kosten.** Gedeelde blokken worden één keer opgeslagen, dus alleen wijzigingen nemen ruimte in.
- **Veilige inloggegevens.** [Repositorygeheimen](/nl/docs/repositories-secrets) worden niet naar forks gekopieerd, zodat een ontwikkelkopie niet als de productie-identiteit tegenover externe diensten kan optreden.

Credentials die in bestanden in de repository staan, worden met de gegevens meegekopieerd. Zie [Wat Rediacc niet isoleert](/nl/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Een omgeving aanmaken en weggooien

1. Fork de repository en start de fork:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Lees de proxyroutes in de uitvoer, of voer `rdc machine status server-1 --containers` uit. De routes van een fork staan onder het subdomein van de bovenliggende repository, bijvoorbeeld `api-fork-feature-x.my-app.server-1.example.com`.
3. Werk in de fork. `rdc repo diff my-app:feature-x` toont welke bestanden zijn gewijzigd.
4. Verwijder de fork als u klaar bent:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Dezelfde opdrachten werken vanuit een script of een CI-job, want `rdc` is een opdrachtregelprogramma. Voeg `--no-wait` toe aan `--up` als de volgende stap niet hoeft te wachten tot de diensten klaar zijn.

## Een toestand bewaren die de moeite waard is

Een fork die nuttig blijkt, kunt u bevriezen in een commit met een naam en later weer uitchecken. Zie [Branchen zoals in Git](/nl/docs/repo-branching).

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [Branchen zoals in Git](/nl/docs/repo-branching)
- [rdc repo diff](/nl/docs/repo-diff)
- [Herstel naar een eerder moment](/nl/docs/time-travel-recovery)
- [Upgrades zonder risico](/nl/docs/risk-free-upgrades)
