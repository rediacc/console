---
title: "Porte, ruter og certifikater"
description: "Hvilke porte Rediacc åbner, hvordan du åbner flere, og grænserne for HTTPS-ruter og certifikater."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: da
sourceHash: "773739ef8badfe13"
---

# Porte, ruter og certifikater

En maskine åbner ingen porte, før der er konfigureret en offentlig IP med `rdc machine infra set <machine> --public-ipv4 <ip>`. Derefter er et lille, fast sæt åbent, og alt andet forbliver lukket, indtil du åbner det.

## Porte, der er åbne som standard

| Port | Protokol | Formål |
|---|---|---|
| 80 | TCP | HTTP, håndteres af Traefik |
| 443 | TCP | HTTPS, håndteres af Traefik |
| 10000-10010 | TCP | Portinterval til TCP-videresendelse, der styres af Rediacc |

Port 80 og 443 adskiller sig fra rå TCP-porte. Reverse proxyen kontrollerer hver forespørgsel mod en udtrykkelig routingtabel. En forespørgsel til et domæne uden en konfigureret tjeneste får en 404 og når aldrig frem til applikationskoden.

## Åbn en anden port

Porte til databaser, caches, message brokers, DNS og mail er lukket som standard. Vil du åbne en port fra én tjeneste, så tilføj labels i dens compose-fil:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Sådan åbner du en port for alle tjenester på en maskine:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Undgå at åbne database- eller cacheporte udadtil. Webtjenester bruger automatiske HTTPS-ruter, og lagertjenester forbliver interne.

## HTTPS-ruter og certifikater

Hver tjeneste med labelen `rediacc.service_port` får automatisk én HTTPS-rute. Antallet af ruter er kun begrænset af repositoryets loft på 61 tjenester.

Wildcard-certifikater udstedes pr. repository ved første udrulning gennem Let's Encrypt med en DNS-01-challenge. Let's Encrypt tillader 50 certifikater pr. registreret domæne pr. uge. Da hvert repository får ét wildcard-certifikat, rammer du loftet, hvis du opretter 50 eller flere repositories under ét domæne på en uge. Forks genbruger det overordnede repositorys certifikat og bruger intet af kvoten.

## Relateret

- [Netværk](/da/docs/networking)
- [Grænser og kvoter](/da/docs/limits)
