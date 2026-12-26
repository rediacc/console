---
title: "Säkerhetsregler"
description: "Kryptering, inloggningsuppgifter, sandlådor och säkerhetspolicyer på värden för Rediaccs repositoryn."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: sv
sourceHash: "92afe2bc30b4bc06"
---

# Säkerhetsregler

Repositoryn är krypterade i vila och isolerade från varandra. Det får några följder för hur applikationer och operatörer arbetar, och de är samlade här.

## Kryptering och inloggningsuppgifter

- **Kryptering är obligatorisk** för vanliga repositoryn, och varje repository har en egen nyckel.
- **Inloggningsuppgifterna finns i CLI-konfigurationen**, `~/.config/rediacc/rediacc.json` för standardkonfigurationen. Förlorar du konfigurationen förlorar du åtkomsten till de krypterade volymerna, så säkerhetskopiera den.
- **Checka aldrig in inloggningsuppgifter.** Använd `env_file`, hemligheter per repository (se [Hemligheter för repositoryn](/sv/docs/repositories-secrets)) och hemligheter som genereras i `up()`.
- **Isolering.** Varje repositorys Docker-daemon, nätverk och lagring är skilda från alla andra repositoryn på maskinen.

## Sandlåda

AI-agenter arbetar som standard i ett läge där bara forkar tillåts. Varje repository har en egen SSH-nyckel, och varje anslutning körs i en sandlåda: andra repositoryn kan inte läsas, skrivningar i hemkatalogen är skilda per repository och kärnan upprätthåller gränsen.

`sudo` misslyckas inuti en sandlåda med `no new privileges flag is set`. Det är avsiktligt: sandlådan tillåter inte att behörigheten höjs, och repositoryts ägare har redan alla behörigheter som behövs inuti repositoryt. Kör privilegierat arbete på värden utanför sandlådan, eller från `up()` i en Rediaccfile som driftsätts med `rdc repo up`.

## Säkerhetspolicyer på värden

`rdc machine setup` installerar ingen egen SELinux-policy eller AppArmor-profil. Containrarna körs under värdens standardpolicy på alla operativsystem som stöds. Värdar som behöver strängare begränsning på containernivå måste konfigurera det före driftsättningen.

| Operativsystem | Standardpolicy |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor med Dockers standardprofil för containrar |
| Fedora 43, Oracle Linux 10 | SELinux i läget enforcing, standardkontext för containrar; ingen extra policy |
| Debian 13 | AppArmor finns men tillämpas inte på alla domäner; Docker-profilen gäller ändå |

Det enda undantaget är en container med etiketten `rediacc.checkpoint=true`, som körs utan begränsning från AppArmor (se [Regler för livemigrering](/sv/docs/rules-of-rediacc-criu)). Om konfigureringen misslyckas med nekanden från SELinux, se [Felsökning](/sv/docs/troubleshooting).

## Relaterat

- [Rediaccs regler](/sv/docs/rules-of-rediacc)
- [Systemkrav](/sv/docs/requirements)
- [Säkerhetsmodell](/sv/docs/security-model)
