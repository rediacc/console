---
title: "Einrichtung des öffentlichen Datenverkehrs"
description: "Basis-Domain, öffentliche Adressen und TLS-Kontakt für eine Maschine festlegen und dann die Proxy-Konfiguration pushen."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: de
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Einrichtung des öffentlichen Datenverkehrs

Eine Maschine, die Repositories im Internet bereitstellt, braucht eine Basis-Domain, ihre öffentlichen Adressen und einen TLS-Kontakt. Diese Infrastruktureinstellungen werden in der Config gespeichert, und ein Push stellt den Reverse-Proxy bereit, der den Datenverkehr zu den Diensten der Repositories routet.

## Eine Maschine konfigurieren

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Option | Bereich | Beschreibung |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Maschine | Öffentliche IPv4-Adresse |
| `--public-ipv6 <ip>` | Maschine | Öffentliche IPv6-Adresse |
| `--base-domain <domain>` | Maschine | Basis-Domain für Anwendungen |
| `--cert-email <email>` | Config | Adresse, die Let's Encrypt für die Zertifikate erhält. Ablaufbenachrichtigungen verschickt es nicht |
| `--cf-dns-token <token>` | Config | Cloudflare-DNS-API-Token für die Zertifikats-Challenge |
| `--tcp-ports <ports>` | Maschine | Zusätzliche TCP-Ports zum Weiterleiten, durch Kommas getrennt (`25,143,993`) |
| `--udp-ports <ports>` | Maschine | Zusätzliche UDP-Ports zum Weiterleiten (`53`) |

Optionen mit Maschinenbereich gelten für eine Maschine. Optionen mit Config-Bereich (`--cert-email`, `--cf-dns-token`) werden einmal gesetzt und von jeder Maschine in der Config geteilt. Proxy-Entrypoints gibt es nur für die Adressfamilien, die konfiguriert sind.

Prüfen Sie das Ergebnis:

```bash
rdc machine infra show server-1
```

## Die Konfiguration pushen

```bash
rdc machine infra push server-1
```

Der Push stellt den passenden Rediacc-Agenten bereit, konfiguriert den Reverse-Proxy und seine Dienste und legt Cloudflare-DNS-Einträge für die Maschine an (`server-1.example.com` und `*.server-1.example.com`), wenn ein DNS-Token gesetzt ist. Fehlende Einträge werden angelegt, geänderte Adressen aktualisiert und korrekte Einträge in Ruhe gelassen. Ohne Token wird DNS mit einer Warnung übersprungen.

Wildcard-Einträge pro Repository legt `rdc repo up` an.

## Das Ergebnis prüfen

1. Führen Sie `rdc machine infra show server-1` aus, um die gespeicherten Einstellungen zu bestätigen.
2. Stellen Sie ein Repository bereit, dessen Dienst ein Label `rediacc.service_port` trägt.
3. Öffnen Sie die URL, die `rdc repo up` am Ende des Deployments ausgibt.

Neue Routen werden einige Sekunden nach einem Deployment aktiv.

## Zertifikate zwischen Maschinen teilen

Zertifikate werden in der Config zwischengespeichert. `rdc machine infra tls push <machine>` kopiert den Cache auf eine Maschine, `tls pull` lädt von ihr herunter und `tls status` listet das zwischengespeicherte Inventar auf. Den Zertifikatsablauf beschreibt [Netzwerk](/de/docs/networking).

## Verwandte Themen

- [Netzwerk](/de/docs/networking) zu Labels, Routing und DNS-Einträgen
- [Maschineneinrichtung](/de/docs/setup) für die Grundeinrichtung
- [Cloud-Bereitstellung](/de/docs/setup-cloud-provisioning), die die Infrastruktur automatisch konfigurieren kann
