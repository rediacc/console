---
title: Understøttede systemer og grænser for checkpoint
description: "Understøttede operativsystemer og krav til kernen."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: da
sourceHash: "3d91bf5fb2f17272"
---

# Understøttede systemer og grænser for checkpoint

Fjernmaskiner skal køre et af de systemer nedenfor, der testes i CI, og have en kerne i version **6.1 eller nyere**. Opsætningen afviser ældre kerner med en klar fejl. Listen svarer til [Systemkrav](/da/docs/requirements).

## Understøttede operativsystemer

| OS | Mindste version | Standardkerne |
|---|---|---|
| Ubuntu | 24.04 LTS (anbefalet) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kerne 6.1 giver forbedringer af lagringen, som har betydning for store datastores, og den er nødvendig for den netværksisolation, der adskiller repositories. Rocky Linux 10 og RHEL 10 understøttes ikke, fordi deres standardkerne leveres uden et lagringsmodul, som Rediacc har brug for. Oracle Linux 10 virker, fordi dens Unbreakable Enterprise Kernel indeholder det.

Alle fem systemer har de kernefunktioner, Rediacc har brug for, herunder cgroups v2. Landlock er påkrævet: Rediacc afviser shells og overførsler med repository-nøgler, når sandbox-kontrollen ikke melder, at Landlock er tilgængelig. Fire systemer aktiverer Landlock som standard. På Oracle Linux 10 skal den føjes til boot-listen `lsm=`. Se [Systemkrav](/da/docs/requirements).

## Grænser for checkpoint og gendannelse

`--checkpoint` accepteres ikke i denne version. Appen starter fra sin disk. Hvad flaget krævede indtil nu, er beskrevet i [Regler for live-migrering](/da/docs/rules-of-rediacc-criu).

## Relateret

- [Systemkrav](/da/docs/requirements)
- [Grænser og kvoter](/da/docs/limits)
