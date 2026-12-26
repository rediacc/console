---
title: "Sikkerhedsregler"
description: "Kryptering, adgangsoplysninger, sandboxing og sikkerhedspolitikker på værten for Rediacc-repositories."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: da
sourceHash: "92afe2bc30b4bc06"
---

# Sikkerhedsregler

Repositories er krypteret i hvile og isoleret fra hinanden. Det har betydning for, hvordan applikationer og operatører arbejder, og reglerne er samlet her.

## Kryptering og adgangsoplysninger

- **Kryptering er obligatorisk** for almindelige repositories, og hvert repository har sin egen nøgle.
- **Adgangsoplysningerne ligger i CLI-konfigurationen**, `~/.config/rediacc/rediacc.json` for standardkonfigurationen. Mister du konfigurationen, mister du adgangen til de krypterede volumener, så sikkerhedskopiér den.
- **Commit aldrig adgangsoplysninger.** Brug `env_file`, hemmeligheder pr. repository (se [Hemmeligheder i repositories](/da/docs/repositories-secrets)) og hemmeligheder, der genereres i `up()`.
- **Isolation.** Hvert repositorys Docker-daemon, netværk og lagerplads er adskilt fra alle andre repositories på maskinen.

## Sandbox

AI-agenter arbejder som standard kun i forks. Hvert repository har sin egen SSH-nøgle, og alle forbindelser er i en sandbox: Andre repositories kan ikke læses, skrivning til hjemmemappen sker pr. repository, og kernen håndhæver grænsen.

`sudo` fejler i en sandbox med `no new privileges flag is set`. Det er bevidst: Sandboxen forbyder udvidelse af rettigheder, og ejeren af repositoryet har allerede alle nødvendige rettigheder inde i repositoryet. Kør privilegeret arbejde på værten uden for sandboxen eller fra `up()` i en Rediaccfile, der udrulles med `rdc repo up`.

## Værtens sikkerhedspolitikker

`rdc machine setup` installerer hverken en egen SELinux-politik eller en AppArmor-profil. Containere kører under værtens standardpolitik på alle understøttede styresystemer. Værter, der kræver strammere begrænsning på containerniveau, skal konfigurere det før udrulning.

| Styresystem | Standardpolitik |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor med Dockers standardprofil til containere |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, standardkontekst for containere; ingen ekstra politik |
| Debian 13 | AppArmor er tilgængelig, men håndhæves ikke på alle domæner; Docker-profilen gælder stadig |

Den eneste undtagelse er en container med labelen `rediacc.checkpoint=true`, som kører uden AppArmor-begrænsning (se [Regler for live-migrering](/da/docs/rules-of-rediacc-criu)). Mislykkes opsætningen, fordi SELinux afviser noget, så se [Fejlfinding](/da/docs/troubleshooting).

## Relateret

- [Reglerne for Rediacc](/da/docs/rules-of-rediacc)
- [Systemkrav](/da/docs/requirements)
- [Sikkerhedsmodel](/da/docs/security-model)
