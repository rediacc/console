---
title: Arkitektur
description: Vad Rediacc ger varje repository, det vill säga CLI:t och serveragenten, en isolerad Docker-daemon och kryptering per repository, och var konfigurationen finns
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: sv
sourceHash: "0044f3aacab2aaa9"
---

# Arkitektur

Rediacc har två delar som talar med varandra över SSH: CLI:t `rdc` på operatörens arbetsstation och Rediacc-agenten på varje server. Den här sidan beskriver hur de delar upp arbetet, vilken isolering varje repository får och var konfigurationen finns.

## Hela stacken

Trafiken går från internet genom en omvänd proxy in till repositoryna på en server. Varje repository är en egen isolerad enhet:

- **En egen Docker-daemon.** Containrar, avbildningar, nätverk och volymer hör till ett enda repository.
- **Ett eget privat nätverksintervall.** Varje tjänst får en egen adress, och containrar i olika repositoryn kan inte nå varandra.
- **En egen krypteringsnyckel.** Repositoryt är krypterat i vila, och nyckeln förvaras i kundens konfiguration.

Den omvända proxyn (Traefik) hittar körande containrar i alla repositoryn och dirigerar publik trafik till dem, utan att du behöver konfigurera proxyn för hand. Se [Nätverk](/sv/docs/networking).

## Två verktyg

- **rdc** körs på macOS, Linux eller Windows. Det läser den lokala konfigurationen, ansluter till servrar över SSH och styr Rediacc-agenten.
- **Rediacc-agenten** körs på servern med rootbehörighet. Den hanterar krypterade repositoryn, deras Docker-daemoner, orkestreringen av tjänster och den omvända proxyn. `rdc` installerar den och håller den uppdaterad.

Varje `rdc`-kommando gör sitt arbete över SSH, så du behöver aldrig själv logga in med SSH. En tumregel för de två delarna finns i [CLI:t och serveragenten](/sv/docs/cli-and-server-agent). För ett lokalt testkluster, se [Experimentella virtuella maskiner](/sv/docs/experimental-vms).

## Användaren rediacc

`rdc machine setup` skapar en systemanvändare `rediacc` som äger filerna i repositoryna och kör funktionerna i Rediaccfile. Ingen loggar in som den. `rdc` ansluter som den konfigurerade SSH-användaren (till exempel `deploy`), och arbetet i repositoryn körs som `rediacc`.

1. SSH-användaren behöver `sudo`-behörighet.
2. All data i repositoryna ägs av `rediacc`, oavsett vilken SSH-användare som hanterar den.
3. `up()` och `down()` i en Rediaccfile körs som `rediacc`.

## Isolering med Docker

När ett repository startar får det en egen Docker-daemon:

- Containrar i olika repositoryn kan inte se varandra.
- Varje repository har en egen avbildningscache, egna nätverk och egna volymer.
- Värdens egen Docker-daemon, om det finns någon, hålls åtskild.

Funktioner i Rediaccfile och skal i repositoryn når rätt daemon automatiskt, eftersom `DOCKER_HOST` redan är satt. Daemonens data ligger i det krypterade repositoryt, så den är isolerad från värden och från andra repositoryn.

En AI-agent som går in i ett repository med `rdc term connect <repo>` får samma isolering: en `rediacc`-session utan särskilda rättigheter, begränsad till det repositoryt och dess enda daemon. Arbetssättet där man forkar först ger varje uppgift en egen fork, så agenten rör aldrig ett grand-repository (produktionen). Se [Säkerhet och spärrar för AI-agenter](/sv/docs/ai-agents-safety).

## Konfigurationens uppbyggnad

Hela CLI:ts tillstånd ligger i en JSON-fil under `~/.config/rediacc/`, till exempel `rediacc.json`. Standardkonfigurationen skapas vid första användningen, och `rdc config init <name>` skapar en med eget namn. Direkt SSH behöver ingen extern tjänst. Den valfria [krypterade synkroniseringen av konfigurationen](/sv/docs/config-storage) lagrar samma fil per team. Dess avsnitt och hur du redigerar den säkert beskrivs i [Konfigurationens struktur](/sv/docs/architecture-config).

## Mer information

- [Lagring och kryptering](/sv/docs/architecture-storage), krypterade repositoryn, lagringstyper och Kubernetes-repositoryn
- [Konfigurationens struktur](/sv/docs/architecture-config), konfigurationsfilen och hur du redigerar den

## Relaterat

- [CLI:t och serveragenten](/sv/docs/cli-and-server-agent)
- [Serverreferens](/sv/docs/server-reference)
- [Säkerhetsmodell](/sv/docs/security-model)
