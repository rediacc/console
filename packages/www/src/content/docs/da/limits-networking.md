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
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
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

Certifikaterne kommer fra Let's Encrypt, som tillader 50 nye pr. registreret domæne pr. uge. Hvor hurtigt du rammer loftet, afhænger af [Cloudflare-tokenet](/da/docs/networking-tls#configure-issuance):

- **Med et token** får hvert repository ét wildcard-certifikat ved sin første udrulning, og dets forks bruger det. 50 nye repositories under ét domæne på en uge rammer loftet.
- **Uden et token** får hver adresse sit eget certifikat, så en ny fork anmoder om ét pr. webtjeneste. 50 nye adresser på en uge rammer loftet.

## Relateret

- [Netværk](/da/docs/networking)
- [Grænser og kvoter](/da/docs/limits)
