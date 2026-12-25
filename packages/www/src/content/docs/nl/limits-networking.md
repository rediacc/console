---
title: Poorten, routes en certificaten
description: Welke poorten Rediacc opent, hoe u er meer beschikbaar maakt en de limieten voor HTTPS-routes en certificaten.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: nl
sourceHash: "773739ef8badfe13"
---

# Poorten, routes en certificaten

Een machine opent geen poorten totdat er met `rdc machine infra set <machine> --public-ipv4 <ip>` een openbaar IP-adres is ingesteld. Daarna staat een kleine vaste set open en blijft al het andere dicht tot u erom vraagt.

## Standaard open poorten

| Poort | Protocol | Doel |
|---|---|---|
| 80 | TCP | HTTP, afgehandeld door Traefik |
| 443 | TCP | HTTPS, afgehandeld door Traefik |
| 10000-10010 | TCP | Bereik voor TCP-doorsturing die Rediacc beheert |

Poort 80 en 443 verschillen van gewone TCP-poorten. De reverse proxy controleert elk verzoek aan de hand van een expliciete routeringstabel. Een verzoek voor een domein zonder ingestelde dienst krijgt een 404 en bereikt de applicatiecode nooit.

## Een andere poort openen

Poorten voor databases, caches, berichtenbrokers, DNS en mail zijn standaard dicht. Wilt u een poort van één dienst beschikbaar maken, voeg dan labels toe in het compose-bestand van die dienst:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Om een poort voor elke dienst op een machine te openen:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Stel poorten van databases of caches liever niet open voor de buitenwereld. Webdiensten gebruiken automatische HTTPS-routes, en opslagdiensten blijven intern.

## HTTPS-routes en certificaten

Elke dienst met het label `rediacc.service_port` krijgt automatisch één HTTPS-route. Het aantal routes wordt alleen begrensd door het maximum van 61 diensten per repository.

Wildcardcertificaten worden per repository bij de eerste deployment uitgegeven via Let's Encrypt, met een DNS-01-challenge. Let's Encrypt staat 50 certificaten per geregistreerd domein per week toe. Omdat elke repository één wildcardcertificaat krijgt, bereikt u die grens als u in een week 50 of meer repository's onder één domein aanmaakt. Forks hergebruiken het certificaat van hun bovenliggende repository en verbruiken niets van het quotum.

## Gerelateerd

- [Netwerken](/nl/docs/networking)
- [Limieten en quota](/nl/docs/limits)
