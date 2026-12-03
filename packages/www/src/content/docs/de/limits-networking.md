---
title: Ports, Routen und Zertifikate
description: Welche Ports Rediacc öffnet, wie man weitere freigibt und welche Limits für HTTPS-Routen und Zertifikate gelten.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: de
sourceHash: "773739ef8badfe13"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Ports, Routen und Zertifikate

Eine Maschine öffnet keine Ports, bis mit `rdc machine infra set <machine> --public-ipv4 <ip>` eine öffentliche IP konfiguriert ist. Danach ist ein kleiner fester Satz offen, und alles andere bleibt geschlossen, bis es angefordert wird.

## Standardmäßig offene Ports

| Port | Protokoll | Zweck |
|---|---|---|
| 80 | TCP | HTTP, von Traefik bedient |
| 443 | TCP | HTTPS, von Traefik bedient |
| 10000-10010 | TCP | Bereich für von Rediacc verwaltete TCP-Weiterleitung |

Die Ports 80 und 443 unterscheiden sich von rohen TCP-Ports. Der Reverse-Proxy prüft jede Anfrage anhand einer ausdrücklichen Routing-Tabelle. Eine Anfrage für eine Domain ohne konfigurierten Dienst erhält ein 404 und erreicht nie Anwendungscode.

## Einen weiteren Port öffnen

Ports für Datenbanken, Caches, Message-Broker, DNS und Mail sind standardmäßig geschlossen. Um den Port eines Dienstes freizugeben, fügen Sie in seiner Compose-Datei Labels hinzu:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Um einen Port für jeden Dienst einer Maschine zu öffnen:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Vermeiden Sie es, Ports von Datenbanken oder Caches nach außen freizugeben. Webdienste nutzen automatische HTTPS-Routen, und Speicherdienste bleiben intern.

## HTTPS-Routen und Zertifikate

Jeder Dienst mit dem Label `rediacc.service_port` erhält automatisch eine HTTPS-Route. Die Zahl der Routen ist nur durch die Grenze von 61 Diensten des Repositorys begrenzt.

Wildcard-Zertifikate werden pro Repository beim ersten Deployment über Let's Encrypt mit einer DNS-01-Challenge ausgestellt. Let's Encrypt erlaubt 50 Zertifikate pro registrierter Domain und Woche. Da jedes Repository ein Wildcard-Zertifikat erhält, erreicht man die Grenze, wenn man 50 oder mehr Repositories unter einer Domain in einer Woche anlegt. Forks verwenden das Zertifikat ihres Originals wieder und verbrauchen nichts vom Kontingent.

## Verwandte Themen

- [Netzwerk](/de/docs/networking)
- [Limits & Kontingente](/de/docs/limits)
