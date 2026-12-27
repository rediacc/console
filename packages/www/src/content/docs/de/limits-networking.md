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
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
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

Die Zertifikate kommen von Let's Encrypt, das 50 neue pro registrierter Domain und Woche erlaubt. Wie schnell diese Grenze erreicht ist, hängt vom [Cloudflare-Token](/de/docs/networking-tls#configure-issuance) ab:

- **Mit einem Token** erhält jedes Repository beim ersten Deployment ein Wildcard-Zertifikat, und seine Forks nutzen es. 50 neue Repositories unter einer Domain in einer Woche erreichen die Grenze.
- **Ohne Token** erhält jede Adresse ein eigenes Zertifikat, ein neuer Fork fordert also eines pro Webdienst an. 50 neue Adressen in einer Woche erreichen die Grenze.

## Verwandte Themen

- [Netzwerk](/de/docs/networking)
- [Limits & Kontingente](/de/docs/limits)
