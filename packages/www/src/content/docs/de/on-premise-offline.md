---
title: "On-Premise offline und CLI"
description: "Den Server auf einer Air-Gapped-Maschine installieren sowie die CLI vom On-Premise-Server installieren und aktualisieren."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: de
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# On-Premise offline und CLI

Air-Gapped-Maschinen installieren aus einem signierten Bundle, das anderswo gebaut wird. Läuft der Server, lässt sich die CLI von ihm installieren und anweisen, sich von ihm zu aktualisieren. Die Standardinstallation beschreibt die [On-Premise-Installation](/de/docs/on-premise).

## Auf einer Air-Gapped-Maschine installieren

1. Bauen Sie auf einer Maschine mit Internetzugang das Bundle:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Der Befehl gibt einen Signer-Fingerabdruck aus. Tragen Sie ihn auf einem anderen Weg als das Bundle auf die Air-Gapped-Seite.

2. Bringen Sie das Bundle zur Workstation, die die Maschine erreicht, und starten Sie die Installation:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Die Installation verifiziert das Bundle, ruft nichts upstream auf und hält beim Lizenzierungsschritt an. Sie schreibt eine Zertifikatsanforderungsdatei. Offline funktioniert nur `--tls byo`.

3. Erzeugen Sie das Zertifikat auf einer Maschine, die online und angemeldet ist:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Führen Sie die Installation aus Schritt 2 mit `--cert cert.json` erneut aus.

Aktualisieren Sie auf dieselbe Weise, mit `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Die CLI vom Server installieren

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Das Skript lädt die CLI vom Server herunter, liest den Update-Kanal vom Server und schreibt eine Standard-Config, die darauf zeigt. `rdc update` prüft danach den Server. Eine Kanal-Variable ist nicht nötig.

Ohne Internetzugang setzen Sie zusätzlich den Ort der Releases, damit Updates vom Server und nicht vom öffentlichen CDN kommen:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Mehrere Server nutzen

Benannte Configs halten Umgebungen auseinander. Jede speichert ihre eigene URL des Account-Servers und ihr eigenes API-Token, sodass der Wechsel der Config den ganzen Kontext wechselt.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variablen

| Variable | Verwendet von | Zweck |
|---|---|---|
| `REDIACC_SERVER_URL` | Installationsskript | URL des Account-Servers |
| `REDIACC_RELEASES_URL` | Installationsskript, Updater | Release-Endpunkt. Standard: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Installationsskript | Den vom Server erkannten Update-Kanal überschreiben |
| `REDIACC_ACCOUNT_SERVER` | CLI | Den Account-Server für alle Befehle überschreiben |
| `REDIACC_UPDATE_CHANNEL` | CLI | Den Kanal für `rdc update` überschreiben |

Die CLI erfährt den öffentlichen Verschlüsselungsschlüssel des Servers, die minimal unterstützte CLI-Version und den Update-Kanal vom Server selbst, sodass nur die Server-URL nötig ist.

## Verwandte Themen

- [On-Premise-Installation](/de/docs/on-premise)
- [On-Premise-Lizenzierung](/de/docs/on-premise-licensing)
- [Release-Kanäle](/de/docs/release-channels)
