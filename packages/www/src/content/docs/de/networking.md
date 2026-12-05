---
title: "Netzwerk"
description: "Wie Dienste in isolierten Repositories erreichbar werden: Kernel-Netzwerkisolation, der Reverse-Proxy, automatische Routen und ein durchgespieltes Deployment."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: de
sourceHash: "fc64105ce4d0a360"
sourceCommit: "ee7c0947f5b215a3c314a58358e6260795c50bbb"
---

# Netzwerk

Jedes Repository läuft in einem eigenen isolierten Docker-Daemon mit einem eigenen Loopback-IP-Bereich. Ein Reverse-Proxy auf der Maschine erkennt laufende Container anhand ihrer Labels und routet Internetverkehr zu ihnen, einschließlich TLS und TCP/UDP-Weiterleitung. Diese Seite behandelt das Modell und ein vollständiges Deployment. Die Einzelheiten stehen auf den Unterseiten.

Wie Dienste Loopback-IPs und das Slot-System `.rediacc.json` erhalten, beschreibt [Dienste](/de/docs/services-networking).

## Netzwerkisolation

Die Isolation ist automatisch und braucht Linux-Kernel 6.1 oder neuer.

- Dienste binden wie gewohnt an `0.0.0.0` oder `127.0.0.1`. Der Kernel schreibt die Adresse auf die zugewiesene Loopback-IP des Dienstes um.
- Eine Verbindung zu einer Loopback-IP außerhalb des eigenen `/26`-Bereichs des Repositorys wird blockiert, sodass ein Repository ein anderes nicht erreichen kann. Forks sind die einzige Ausnahme: Ihre Verbindungen in den Bereich des Originals werden auf die eigenen Dienste des Forks umgeleitet (siehe [Limits](/de/docs/limits)).

## Wie das Routing funktioniert

Auf jeder Maschine laufen zwei Komponenten. Der Route-Server erkennt Container über alle Repository-Daemons hinweg und liest deren Labels. Traefik fragt den Route-Server alle paar Sekunden ab und wendet das Ergebnis an: HTTP/HTTPS-Routing, TLS-Terminierung und TCP/UDP-Weiterleitung.

Ein mit `renet compose` gestarteter Container wird ohne manuelle Proxy-Konfiguration routbar. Ein Update von renet auf einer Maschine startet den Route-Server kurz neu. Traefik bedient in der Zwischenzeit weiter die zuletzt bekannte Konfiguration, sodass der Datenverkehr nicht unterbrochen wird und Anwendungs-Container unberührt bleiben.

Zwei Label-Ebenen steuern das Routing:

- **`rediacc.*`-Labels** werden automatisch eingefügt. Ein Container mit nur diesen erhält eine automatische Route, `{service}.{repo}.{machine}.{baseDomain}`. Ein Fork erhält `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` unter dem Wildcard-Zertifikat des Originals, sodass ein Fork kein neues Zertifikat braucht.
- **`traefik.*`-Labels** werden in der Compose-Datei für eigene Domains, TLS und Entrypoints geschrieben.

Beide Ebenen beschreiben die [Routing-Labels](/de/docs/networking-labels).

## Eine Webanwendung bereitstellen

Das stellt eine App unter `app.example.com` mit TLS bereit. Die Datenbank trägt keine Traefik-Labels und bleibt intern.

1. Konfigurieren Sie die Maschine einmalig ([Maschineneinrichtung](/de/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Richten Sie einen A-Eintrag für `app.example.com` auf die öffentliche IP der Maschine ([DNS und Ports](/de/docs/networking-dns-ports)).
3. Fügen Sie dem Dienst in der `docker-compose.yml` Labels hinzu:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Starten Sie das Repository aus einem Rediaccfile, dessen `up()` `renet compose -- up -d` ausführt:

   ```bash
   rdc repo up my-app
   ```

Innerhalb von Sekunden wird die Route erkannt und ein Zertifikat angefordert, und `https://app.example.com` ist live.

## Fehlerbehebung

Führen Sie die Prüfungen auf der Maschine mit `renet proxy status`, `renet proxy routes` und `renet proxy health` aus.

| Problem | Ursache | Lösung |
|---|---|---|
| Dienst fehlt in den Routen | Container gestoppt oder Labels fehlen | Den Container im Daemon des Repositorys und seine Labels prüfen |
| Zertifikat nicht ausgestellt | DNS zeigt nicht auf die Maschine, oder das Cloudflare-Token ist ungültig | DNS-Auflösung und Token-Berechtigungen prüfen |
| 502 Bad Gateway | Anwendung lauscht nicht auf `loadbalancer.server.port` | Den Port an die Anwendung anpassen |
| TCP-Port nicht erreichbar | Port nicht registriert | `rdc machine infra set <machine> --tcp-ports ...` ausführen, dann `rdc machine infra push` |
| Relay (STUN/TURN) nicht erreichbar | Beim Start zwischengespeicherte Adressen | Den Dienst nach DNS- oder IP-Änderungen neu anlegen |

## Verwandte Themen

- [Routing-Labels](/de/docs/networking-labels)
- [TLS-Zertifikate](/de/docs/networking-tls)
- [DNS und Ports](/de/docs/networking-dns-ports)
- [Dienste](/de/docs/services)
- [Maschineneinrichtung](/de/docs/setup)
