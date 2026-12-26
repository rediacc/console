---
title: "Beveiligingsregels"
description: "Versleuteling, inloggegevens, sandboxing en beveiligingsbeleid van de host voor Rediacc-repository's."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: nl
sourceHash: "92afe2bc30b4bc06"
---

# Beveiligingsregels

Repository's zijn in rust versleuteld en van elkaar geïsoleerd. Een paar gevolgen daarvan raken de manier waarop applicaties en operators werken, en die staan hier bij elkaar.

## Versleuteling en inloggegevens

- **Versleuteling is verplicht** voor standaardrepository's, en elke repository heeft een eigen sleutel.
- **Inloggegevens staan in de CLI-configuratie**, `~/.config/rediacc/rediacc.json` voor de standaardconfiguratie. Wie de configuratie kwijtraakt, verliest de toegang tot de versleutelde volumes, dus maak er een back-up van.
- **Commit nooit inloggegevens.** Gebruik `env_file`, geheimen per repository (zie [Repositorygeheimen](/nl/docs/repositories-secrets)) en geheimen die in `up()` worden gegenereerd.
- **Isolatie.** De Docker-daemon, het netwerk en de opslag van elke repository zijn gescheiden van elke andere repository op de machine.

## Sandbox

AI-agents werken standaard in een modus met alleen forks. Elke repository heeft een eigen SSH-sleutel, en elke verbinding zit in een sandbox: andere repository's zijn niet leesbaar, schrijfacties in de thuismap zijn per repository, en de kernel dwingt de grens af.

`sudo` mislukt binnen een sandbox met `no new privileges flag is set`. Dat is bewust: de sandbox verbiedt het verhogen van rechten, en de eigenaar van de repository heeft binnen de repository al alle benodigde rechten. Voer geprivilegieerd werk op de host buiten de sandbox uit, of vanuit `up()` in een Rediaccfile die met `rdc repo up` wordt gedeployd.

## Beveiligingsbeleid van de host

`rdc machine setup` installeert geen eigen SELinux-beleid of AppArmor-profiel. Containers draaien op elk ondersteund besturingssysteem onder het standaardbeleid van de host. Hosts die op containerniveau een strengere afscherming nodig hebben, moeten die vóór het deployen configureren.

| Besturingssysteem | Standaardbeleid |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor met het standaard Docker-containerprofiel |
| Fedora 43, Oracle Linux 10 | SELinux in de modus enforcing, standaard containercontext; geen extra beleid |
| Debian 13 | AppArmor beschikbaar maar niet in alle domeinen afgedwongen; het Docker-profiel geldt wel |

De enige uitzondering is een container met het label `rediacc.checkpoint=true`, die zonder AppArmor-afscherming draait (zie [Regels voor live migratie](/nl/docs/rules-of-rediacc-criu)). Mislukt de setup met SELinux-weigeringen, zie dan [Problemen oplossen](/nl/docs/troubleshooting).

## Gerelateerd

- [Regels van Rediacc](/nl/docs/rules-of-rediacc)
- [Vereisten](/nl/docs/requirements)
- [Beveiligingsmodel](/nl/docs/security-model)
