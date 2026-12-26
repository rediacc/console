---
title: Architectuur
description: Wat Rediacc elke repository geeft - de CLI en de serveragent, een geïsoleerde Docker-daemon en versleuteling per repository, en waar de configuratie staat
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: nl
sourceHash: "0044f3aacab2aaa9"
---

# Architectuur

Rediacc bestaat uit twee delen die via SSH met elkaar communiceren: de `rdc`-CLI op het werkstation van de beheerder en de Rediacc-agent op elke server. Deze pagina beschrijft hoe ze het werk verdelen, welke isolatie elke repository krijgt en waar de configuratie staat.

## De volledige stack

Verkeer komt van het internet via een reverse proxy binnen in de repository's op een server. Elke repository is een eigen geïsoleerde eenheid:

- **Een eigen Docker-daemon.** Containers, images, netwerken en volumes horen bij één repository.
- **Een eigen privé netwerkbereik.** Elke dienst krijgt een eigen adres, en containers van verschillende repository's kunnen elkaar niet bereiken.
- **Een eigen versleutelingssleutel.** De repository is in rust versleuteld, en de sleutel wordt in de configuratie van de klant bewaard.

De reverse proxy (Traefik) ontdekt de draaiende containers in alle repository's en stuurt openbaar verkeer ernaartoe, zonder dat u de proxy handmatig hoeft te configureren. Zie [Netwerken](/nl/docs/networking).

## Twee hulpmiddelen

- **rdc** draait op macOS, Linux of Windows. Het leest de lokale configuratie, maakt via SSH verbinding met servers en stuurt de Rediacc-agent aan.
- **De Rediacc-agent** draait met root-rechten op de server. De agent beheert versleutelde repository's, hun Docker-daemons, de orkestratie van diensten en de reverse proxy. `rdc` installeert de agent en houdt hem up-to-date.

Elke `rdc`-opdracht werkt via SSH, dus u hoeft niet zelf via SSH in te loggen. Zie [De CLI en de serveragent](/nl/docs/cli-and-server-agent) voor een vuistregel over de twee delen. Zie [Experimentele VM's](/nl/docs/experimental-vms) voor een lokaal testcluster.

## De gebruiker rediacc

`rdc machine setup` maakt een systeemgebruiker `rediacc` aan die eigenaar is van de repositorybestanden en de Rediaccfile-functies uitvoert. Niemand logt als deze gebruiker in. `rdc` maakt verbinding als de geconfigureerde SSH-gebruiker (bijvoorbeeld `deploy`), en het werk in de repository draait als `rediacc`.

1. De SSH-gebruiker heeft `sudo`-rechten nodig.
2. Alle repositorygegevens zijn eigendom van `rediacc`, welke SSH-gebruiker ze ook beheert.
3. `up()` en `down()` in een Rediaccfile draaien als `rediacc`.

## Docker-isolatie

Wanneer een repository start, krijgt ze een eigen Docker-daemon:

- Containers van verschillende repository's kunnen elkaar niet zien.
- Elke repository heeft een eigen imagecache, netwerken en volumes.
- Als de host zelf een Docker-daemon heeft, blijft die gescheiden.

Rediaccfile-functies en repositoryshells komen automatisch bij de juiste daemon uit, met `DOCKER_HOST` al ingesteld. De gegevens van de daemon staan in de versleutelde repository en zijn dus geïsoleerd van de host en van andere repository's.

Een AI-agent die met `rdc term connect <repo>` een repository binnengaat, krijgt dezelfde isolatie: een `rediacc`-sessie zonder bijzondere rechten, beperkt tot die repository en haar ene daemon. De werkwijze met eerst een fork geeft elke taak een eigen fork, zodat de agent nooit een grand-repository (productie) aanraakt. Zie [Veiligheid en vangrails voor AI-agents](/nl/docs/ai-agents-safety).

## Opbouw van de configuratie

Alle toestand van de CLI staat in één JSON-bestand onder `~/.config/rediacc/`, zoals `rediacc.json`. De standaardconfiguratie wordt bij het eerste gebruik aangemaakt, en `rdc config init <name>` maakt een configuratie met een naam aan. Voor directe SSH is geen externe dienst nodig. Met de optionele [versleutelde synchronisatie van de configuratie](/nl/docs/config-storage) wordt hetzelfde bestand per team opgeslagen. De onderdelen ervan en veilig bewerken staan in [Opbouw van de configuratie](/nl/docs/architecture-config).

## Meer details

- [Opslag en versleuteling](/nl/docs/architecture-storage), versleutelde repository's, opslag-backends en Kubernetes-repository's
- [Opbouw van de configuratie](/nl/docs/architecture-config), het configuratiebestand en hoe u het bewerkt

## Gerelateerd

- [De CLI en de serveragent](/nl/docs/cli-and-server-agent)
- [Serverreferentie](/nl/docs/server-reference)
- [Beveiligingsmodel](/nl/docs/security-model)
