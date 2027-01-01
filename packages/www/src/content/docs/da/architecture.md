---
title: "Arkitektur"
description: "Hvad Rediacc giver hvert repository: CLI'en og serveragenten, en isoleret Docker-daemon og kryptering pr. repository, og hvor konfigurationen ligger"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: da
sourceHash: "0044f3aacab2aaa9"
---

# Arkitektur

Rediacc består af to dele, der taler sammen over SSH: `rdc`-CLI'en på operatørens arbejdsstation og Rediacc-agenten på hver server. Denne side beskriver, hvordan de deler arbejdet, hvilken isolation hvert repository får, og hvor konfigurationen ligger.

## Hele stakken

Trafikken går fra internettet gennem en reverse proxy ind til repositories på en server. Hvert repository er sin egen isolerede enhed:

- **Sin egen Docker-daemon.** Containere, images, netværk og volumener tilhører ét repository.
- **Sit eget private netværksområde.** Hver tjeneste får sin egen adresse, og containere fra forskellige repositories kan ikke nå hinanden.
- **Sin egen krypteringsnøgle.** Repositoryet er krypteret i hvile, og nøglen opbevares i kundens konfiguration.

Reverse proxyen (Traefik) finder kørende containere på tværs af alle repositories og sender offentlig trafik til dem uden manuel proxykonfiguration. Se [Netværk](/da/docs/networking).

## To værktøjer

- **rdc** kører på macOS, Linux eller Windows. Det læser den lokale konfiguration, opretter forbindelse til servere over SSH og styrer Rediacc-agenten.
- **Rediacc-agenten** kører på serveren med root-rettigheder. Den administrerer krypterede repositories, deres Docker-daemoner, orkestreringen af tjenester og reverse proxyen. `rdc` installerer den og holder den opdateret.

Hver `rdc`-kommando udfører sit arbejde over SSH, så du behøver ikke at logge ind med SSH manuelt. En tommelfingerregel for de to dele finder du i [CLI'en og serveragenten](/da/docs/cli-and-server-agent). En lokal testklynge er beskrevet i [Eksperimentelle VM'er](/da/docs/experimental-vms).

## Brugeren rediacc

`rdc machine setup` opretter en systembruger `rediacc`, som ejer repository-filerne og kører funktionerne i Rediaccfile. Ingen logger ind som denne bruger. `rdc` opretter forbindelse som den konfigurerede SSH-bruger (for eksempel `deploy`), og arbejdet i repositoryet kører som `rediacc`.

1. SSH-brugeren skal have `sudo`-rettigheder.
2. Alle repository-data ejes af `rediacc`, uanset hvilken SSH-bruger der administrerer dem.
3. `up()` og `down()` i en Rediaccfile kører som `rediacc`.

## Isolation med Docker

Når et repository starter, får det sin egen Docker-daemon:

- Containere fra forskellige repositories kan ikke se hinanden.
- Hvert repository har sin egen image-cache, sine egne netværk og volumener.
- Værtens egen Docker-daemon, hvis der er en, holdes adskilt.

Funktioner i Rediaccfile og repositoryets shells når automatisk den rigtige daemon, fordi `DOCKER_HOST` allerede er sat. Daemonens data ligger inde i det krypterede repository, så de er isoleret fra værten og fra andre repositories.

En AI-agent, der går ind i et repository med `rdc term connect <repo>`, får den samme isolation: en `rediacc`-session uden særlige rettigheder, der er begrænset til det repository og dets ene daemon. Arbejdsgangen med fork først giver hver opgave sin egen fork, så agenten aldrig rører et grand-repository (produktion). Se [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety).

## Konfigurationens opbygning

Al CLI-tilstand er én JSON-fil under `~/.config/rediacc/`, for eksempel `rediacc.json`. Standardkonfigurationen oprettes ved første brug, og `rdc config init <name>` opretter en navngiven konfiguration. Direkte SSH kræver ingen ekstern tjeneste. Den valgfrie [krypterede synkronisering af konfigurationen](/da/docs/config-storage) gemmer den samme fil pr. team. Filens afsnit og sikker redigering er beskrevet i [Konfigurationens opbygning](/da/docs/architecture-config).

## Flere detaljer

- [Lagerplads og kryptering](/da/docs/architecture-storage): krypterede repositories, lagerbackends og Kubernetes-repositories
- [Konfigurationens opbygning](/da/docs/architecture-config): konfigurationsfilen, og hvordan du redigerer den

## Relateret

- [CLI'en og serveragenten](/da/docs/cli-and-server-agent)
- [Serverreference](/da/docs/server-reference)
- [Sikkerhedsmodel](/da/docs/security-model)
