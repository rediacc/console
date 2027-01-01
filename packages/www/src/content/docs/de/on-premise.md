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
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# On-Premise-Installation

Rediacc kann den Account-Server, das Webportal und die CLI-Verteilung auf einer Infrastruktur betreiben, die der Kunde kontrolliert. `rdc server install` erledigt die ganze Arbeit auf einer über SSH erreichbaren Maschine: Maschinenprüfungen, Einrichtung des Rediacc-Agenten, DNS, TLS, Schlüsselerzeugung, Lizenzierung, Start und das Owner-Konto. Ein registriertes Konto ist erforderlich (`rdc auth login`). Der Server verwaltet seine Lizenzen danach innerhalb der Plangrenzen selbst.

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
   | `letsencrypt` | Port 443 aus dem Internet erreichbar. Let's Encrypt erhält die Adresse aus `--cert-email`, verschickt aber keine Ablaufbenachrichtigungen. |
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

## Passkeys und Config Storage

[Config Storage](/de/docs/config-storage) braucht Passkeys, und ein Browser bindet jeden Passkey an die Domain des Portals. Der Server entnimmt beide Werte seiner öffentlichen Adresse, eine Installation mit `--domain` braucht also keine weitere Einstellung. Zwei Variablen in der `secrets.env` des Servers überschreiben sie:

| Variable | Wert |
|---|---|
| `WEBAUTHN_ORIGIN` | Die Adresse, unter der das Portal geöffnet wird, zum Beispiel `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Die Domain, an die Passkeys gebunden sind: der Host dieser Adresse oder eine übergeordnete Domain |

Mit einem Wert, der nicht funktionieren kann, startet der Server nicht, und das Log nennt den Wert, der zu korrigieren ist. Unter einer IP-Adresse oder über unverschlüsseltes HTTP bieten Browser keine Passkeys an. Der Server läuft dann ohne Config Storage und schreibt den Grund ins Log.

Wird die Domain später geändert, sind vorhandene Passkeys unbrauchbar. Mitglieder öffnen Config Storage dann mit ihrem Recovery-Kit und fügen einen neuen Passkey hinzu.

## Aktualisieren

| Komponente | Befehl |
|---|---|
| CLI | `rdc update` |
| Der Rediacc-Agent auf der Maschine | `rdc machine setup <machine>` |
| Server-Image und Vorlage | `rdc server upgrade <domain>` |

`rdc server upgrade` forkt das Repository als Rückfallpunkt, legt das neue Image ab, wendet die Vorlage erneut an, wenn die eingebaute neuer ist, und startet neu. Es akzeptiert `--image`, `--image-file` und `--local-image` wie die Installation.

## Remote-MCP-Endpunkt

Der Server hostet den [Remote-MCP-Endpunkt](/de/docs/ai-agents-mcp-remote) ebenfalls unter `/mcp`. Ein Agent verbindet sich also mit `/mcp/g/<grantId>` auf der eigenen Domain des Servers statt mit einer Adresse wie `mcp.<region>.rediacc.cloud`. Hier läuft derselbe Handler wie in der Cloud, auf der Datenbank des Servers und mit denselben Limits von 60 Aufrufen pro Minute und 5 gleichzeitigen Aufrufen pro Grant.

Tool-Aufrufe laufen auf einem Daemon, den die Organisation selbst betreibt. Er wird mit `rdc serve --mode daemon` gestartet, und `REDIACC_TOKEN` enthält ein Token mit den Scopes `proxy:exec` und `audit:write`, das ein Owner oder Admin erstellt hat (siehe [Proxy & Executor](/de/docs/proxy-and-executor)). Der Server erreicht ihn über die Einstellung `EXECUTOR_URL` oder über eine an der Organisation gespeicherte Executor-URL, wenn eine Installation mehrere Organisationen bedient. Die URL muss HTTPS verwenden, HTTP ist nur zu einer Loopback-Adresse erlaubt, und ein hinterlegtes CA-Zertifikat fixiert das Zertifikat des Daemons. Eine Organisation ohne nutzbaren Daemon erhält `EXECUTOR_NOT_MAPPED` oder `EXECUTOR_ENDPOINT_REFUSED`, nie den Daemon einer anderen Organisation. Eine Lizenz, die ein Befehl braucht, wird auf die Person ausgestellt, die ihn aufgerufen hat.

Unterschiede zur Cloud:

- Cloudflare sitzt nicht im Pfad. Die Secrets, die die Cloud als Worker-Secrets hält, liegen hier als Umgebungsvariablen oder Konfiguration auf dem Server-Host, sodass der Zugriff auf diesen Host die Worker-Secret-Grenze ersetzt.
- Die beiden Schlüssel für die Anfragensignatur sind pro Prozess zufällig. Eine Anmeldung oder Bestätigung, die während eines Neustarts läuft, wird erneut abgefragt.
- OAuth-Clients, die sich über ein Metadatendokument registrieren, setzen voraus, dass der Server es abrufen kann. Ein Host ohne Internetzugang kann sie daher nicht registrieren. Das Agent-Bearer-Token funktioniert weiterhin.

## Verwandte Themen

- [On-Premise-Lizenzierung](/de/docs/on-premise-licensing): Delegierungszertifikate und Erneuerung
- [On-Premise offline und CLI](/de/docs/on-premise-offline): Air-Gapped-Installationen und die CLI vom Server
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [Release-Kanäle](/de/docs/release-channels)
