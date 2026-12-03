---
title: "On-Premise-Installation"
description: "Den Rediacc-Account-Server mit einem Befehl auf einer Maschine unter der Kontrolle des Operators installieren und aktuell halten."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: de
sourceHash: "ad1d0279cc629974"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# On-Premise-Installation

Rediacc kann den Account-Server, das Webportal und die CLI-Verteilung auf einer Infrastruktur betreiben, die der Kunde kontrolliert. `rdc server install` erledigt die ganze Arbeit auf einer über SSH erreichbaren Maschine: Maschinenprüfungen, renet-Einrichtung, DNS, TLS, Schlüsselerzeugung, Lizenzierung, Start und das Owner-Konto. Ein registriertes Konto ist erforderlich (`rdc auth login`). Der Server verwaltet seine Lizenzen danach innerhalb der Plangrenzen selbst.

Jeder Wert hat ein Flag. In einem Terminal wird ein fehlender Wert abgefragt. Mit `--yes` wird nichts abgefragt, und ein fehlender Wert wird abgelehnt. Jeder Schritt wird festgehalten, sodass ein erneuter Lauf Erledigtes überspringt.

## Installieren

Die Maschine muss bereits existieren: ein Server in einem Rechenzentrum oder ein Gerät im LAN. Cloud-VMs werden zuerst mit `rdc machine provision` angelegt.

1. Installieren Sie auf einer konfigurierten Maschine oder registrieren Sie eine neue über ihre Adresse:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` und `--name` legen den SSH-Port und den registrierten Maschinennamen fest.

2. Legen Sie die DNS-Einträge an, die die Installation ausgibt. Sie listet die A- und AAAA-Einträge für die Server-Domain und die Domain ihres Backup-Stores (`--store-domain`) auf und wartet, bis beide aufgelöst werden. In eine Zone wird kein Eintrag geschrieben. `--no-dns-wait` gibt sie aus und macht weiter, was zu einem LAN-Namen passt.

3. Wählen Sie mit `--tls` eine TLS-Methode:

   | Methode | Braucht |
   |---|---|
   | `letsencrypt` | Ports 80 und 443 aus dem Internet erreichbar. `--cert-email` erhält Ablaufbenachrichtigungen. |
   | `cloudflare` | `--cf-token`, für die DNS-01-Challenge |
   | `byo` | `--tls-cert` und `--tls-key` für ein PEM-Zertifikat, das beide Domains abdeckt. `--tls-ca` nennt die CA, die die Zustandsprüfung nutzt. |

4. Speichern Sie das Recovery-Bundle. In einem Terminal endet die Installation damit, es einmal auszugeben: die Signaturschlüssel und die Zugangsdaten des Objektspeichers. Es wird nie protokolliert und ist nie Teil von `--output json`. Schreiben Sie es jederzeit erneut:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` schreibt die Datei mit Rechten nur für den Eigentümer. Ohne es geht das Bundle auf stdout. `--bws-project <id>` kopiert die Schlüssel zusätzlich in ein Bitwarden-Secrets-Manager-Projekt. Ohne es verlassen die Schlüssel die Maschine nur im Recovery-Bundle.

Das Server-Image ist standardmäßig `ghcr.io/rediacc/server:latest`. `--image` wählt eine andere Referenz, `--image-file` liefert ein `docker save`-Tar mit, und `--local-image` sichert das `--image` aus dem lokalen Docker und liefert es mit. Die letzten beiden vermeiden den Registry-Zugriff von der Maschine aus.

## Status prüfen

```bash
rdc server status accounts.example.com
```

Der Status zeigt Zustand, Tarif, Zertifikat und Image. `--machine` und `--repo` benennen das Ziel, wenn das Gerät keinen Installationsdatensatz für die Domain hat.

## Aktualisieren

| Komponente | Befehl |
|---|---|
| CLI | `rdc update` |
| renet auf der Maschine | `rdc machine setup <machine>` |
| Server-Image und Vorlage | `rdc server upgrade <domain>` |

`rdc server upgrade` forkt das Repository als Rückfallpunkt, legt das neue Image ab, wendet die Vorlage erneut an, wenn die eingebaute neuer ist, und startet neu. Es akzeptiert `--image`, `--image-file` und `--local-image` wie die Installation.

## Verwandte Themen

- [On-Premise-Lizenzierung](/de/docs/on-premise-licensing): Delegierungszertifikate und Erneuerung
- [On-Premise offline und CLI](/de/docs/on-premise-offline): Air-Gapped-Installationen und die CLI vom Server
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [Release-Kanäle](/de/docs/release-channels)
