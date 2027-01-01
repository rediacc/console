---
title: "TLS-Zertifikate"
description: "Automatische Let's-Encrypt-Zertifikate, Wildcard-Abdeckung, Zertifikate in ein Repository exportieren und den Client-Cache synchronisieren."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: de
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS-Zertifikate

Zertifikate werden automatisch über Let's Encrypt ausgestellt. Mit einem Cloudflare-Token sind es Wildcard-Zertifikate, ausgestellt mit der DNS-01-Challenge. Ohne Token erhält jede Adresse ein eigenes Zertifikat. Die Zugangsdaten werden einmal pro Config gesetzt und von allen Maschinen geteilt. Die Erneuerung erfolgt auf der Maschine etwa 30 Tage vor dem Ablauf, ohne dass etwas zu tun ist.

## Die Ausstellung konfigurieren

1. Erstellen Sie ein Cloudflare-API-Token mit `Zone:Zone:Read` und `Zone:DNS:Edit` für die abzusichernden Domains.
2. Speichern Sie es und pushen Sie die Konfiguration:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Ohne das Token funktioniert HTTPS für jede Adresse, die auf die Maschine zeigt, solange Let's Encrypt dort Port 443 erreicht. Wildcard-Zertifikate lassen sich nicht ausstellen, also fordert jede neue Adresse ein eigenes Zertifikat an, und ein Fork eines pro Webdienst. Let's Encrypt erlaubt [50 pro Domain und Woche](/de/docs/limits-networking#https-routes-and-certificates).

## Was jede Route erhält

Mit dem Token:

- **Automatische Routen** nutzen pro Repository einen Wildcard, `*.marketing.server-1.example.com`, der beim ersten `rdc repo up` angefordert wird.
- **Forks** verwenden den Wildcard des Originals wieder und lösen nie eine neue Anforderung aus.
- **Routen mit eigener Domain** (`rediacc.domain`) nutzen den Wildcard der Basis-Domain, `*.example.com`. Ihre zweite Adresse unter der Maschine nutzt `*.server-1.example.com`.
- **Routen mit `tls.certresolver=letsencrypt`** erhalten Wildcard-Namen, die aus dem Hostnamen der Route ergänzt werden. Ein Hostname außerhalb der Basis-Domain erhält ein Zertifikat nur für diesen Namen.

## Ein Zertifikat in einem Container nutzen

Ein Dienst, der Zertifikatsdateien selbst liest, etwa ein Mailserver, aktiviert das mit dem Label `rediacc.cert_export=true` an seinem gerouteten Container. Die Maschine schreibt dann die Zertifikate für die Hosts, die in den Traefik-Regeln dieses Repositorys genannt sind, in den Repository-Mount:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Es werden nur die eigenen Hosts eines Repositorys exportiert, sodass kein Repository das Zertifikat eines anderen erhalten kann. Die Dateien werden alle paar Minuten und bei jeder Routenänderung aktualisiert. Binden Sie das Verzeichnis in der Compose-Datei schreibgeschützt ein. Eine Compose-Datei in einem Unterverzeichnis wie `mail/` erreicht es über das übergeordnete:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Bleibt `data/tls/<domain>/` leer, prüfen Sie drei Dinge:

1. Der geroutete Container trägt `rediacc.cert_export=true`.
2. Die Domain erscheint in einer seiner Traefik-Regeln `Host` oder `HostSNI` und hat ein ausgestelltes Zertifikat.
3. Der Export ist installiert. `rdc machine infra push <machine>` installiert ihn zusammen mit dem Proxy; führen Sie den Befehl im Zweifel erneut aus.

## Zertifikats-Cache auf dem Client

Die CLI hält in der Config eine komprimierte Kopie der ausgestellten Zertifikate, nach Basis-Domain geordnet. So können mehrere Maschinen Zertifikate teilen, und sie dient als Offline-Inventar.

| Aktion | Befehl |
|---|---|
| Von einer Maschine abrufen | `rdc machine infra tls pull <machine>` |
| An eine Maschine senden | `rdc machine infra tls push <machine>` |
| Beim Prüfen des Status abrufen | `rdc machine status <machine> --sync-certs` |
| Den Cache anzeigen | `rdc machine infra tls status` |
| Veraltete Einträge entfernen | `rdc config prune --certs-only` |

`rdc repo up` ruft automatisch ab, wenn die zwischengespeicherte Kopie der Basis-Domain älter als 6 Stunden ist. `rdc machine infra push` sendet den Cache an die Maschine, und das Zertifikat mit dem längeren Ablauf gewinnt. Jeder Abruf bereinigt veraltete Einträge automatischer Routen und Zertifikate, die seit mehr als 7 Tagen abgelaufen sind.

## Verwandte Themen

- [Netzwerk](/de/docs/networking)
- [Routing-Labels](/de/docs/networking-labels)
- [DNS und Ports](/de/docs/networking-dns-ports)
- [Maschineneinrichtung](/de/docs/setup#infrastructure-configuration)
