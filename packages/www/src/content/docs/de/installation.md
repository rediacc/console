---
title: "Installation"
description: "Die rdc-CLI unter Linux, macOS und Windows installieren, aktualisieren und zurücksetzen."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: de
sourceHash: "9f70969f6bd1600f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Installation

`rdc` ist das einzige Werkzeug, das von Hand installiert wird, und es läuft auf der Workstation. Den Rediacc-Agenten auf dem Server installiert `rdc machine setup`. Wählen Sie unten eine Installationsmethode und prüfen Sie sie dann mit `rdc --version`.

## Installationsskript

Linux und macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Die Binärdatei landet in `$HOME/.local/bin`. Fügen Sie dieses Verzeichnis im Shell-Profil zu `PATH` hinzu, falls es fehlt.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Die Binärdatei landet in `%LOCALAPPDATA%\rediacc\bin`, und das Installationsprogramm bietet an, sie zu `PATH` hinzuzufügen.

## Paketmanager

Alle Repositories liegen unter `releases.rediacc.com/<format>/<channel>/`. Ersetzen Sie `stable` durch `edge` für den Edge-Kanal.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-kompatibel)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** braucht Node.js 24.15 oder neuer:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Diese Paketmanager installieren nur die CLI. Die Server-Betriebssysteme stehen unter [Anforderungen](/de/docs/requirements). Rocky und Alma 10 führen die CLI aus, aber nicht als Server.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tags: `:stable` (auch `:latest`), `:edge` und `:<version>` für einen unveränderlichen Pin.

## Aktualisieren und zurücksetzen

| Aufgabe | Befehl |
|------|---------|
| Aktualisieren | `rdc update` |
| Prüfen, ohne zu installieren | `rdc update --check-only` |
| Version, Kanal und Status anzeigen | `rdc update --status` |
| Zur vorherigen Version zurückkehren | `rdc update --rollback` |

## Release-Kanäle

`stable` erhält ein Release nach sieben Tagen auf `edge`, `edge` erhält jeden Merge in main. Vorschau-Builds nutzen einen Kanal `pr-N`. Der Kanal gilt gleichermaßen für Installationsskripte, Paket-Repositories, Docker-Tags und `rdc update`. Die Abwägungen stehen unter [Release-Kanäle](/de/docs/release-channels).

Die Installationsskripte verwenden standardmäßig `edge` oder den Kanal, der bereits in einer vorhandenen Config gespeichert ist. Wählen Sie einen anderen Kanal, indem Sie die Variable in der Shell setzen, die das Skript ausführt:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Eine CLI, die von einer Pull-Request-Vorschauseite installiert wurde, ist automatisch für diese Vorschau konfiguriert: Updates und Account-Befehle folgen dem Kanal und Server `pr-N`.

## Updates der Remote-Binärdatei

Befehle, die eine Maschine ändern, etwa Deployments, Backups und `rdc machine setup`, installieren zuvor den passenden Rediacc-Agenten darauf. Das Update unterbricht den Datenverkehr nicht: Routen werden weiter aus ihrer letzten Konfiguration bedient, bestehende Verbindungen sind nicht betroffen, und Anwendungs-Container bleiben unberührt. Reine Lesebefehle ersetzen den Agenten nie und geben eine Warnung aus, wenn die Versionen abweichen.

Die Aktualisierung der Proxy-Routen nach einem Update überspringen Sie mit `--skip-router-restart` oder `REDIACC_SKIP_ROUTER_RESTART=1`.

## Nutzungsdaten

`rdc` sendet Nutzungsdaten, zum Beispiel welcher Befehl lief, wie lange er dauerte und ob er fehlschlug, erst, nachdem eine Person Ja gesagt hat. Es fragt einmal an einem Terminal, bei `rdc auth login` oder `rdc config init`. Die [Telemetrie-Richtlinie](/de/telemetry-policy) nennt alles. Die Antwort lässt sich jederzeit ändern:

| Aufgabe | Befehl |
|------|---------|
| Nein sagen | `rdc telemetry off` |
| Die Frage erneut sehen und beantworten | `rdc telemetry on` |
| Anzeigen, ob ein oder aus, und warum | `rdc telemetry status` |

Die Antwort gilt für jede Config und jeden `rdc`-Befehl desselben Benutzerkontos. Sie wird nur auf dem Gerät gespeichert und nie synchronisiert. Keine Antwort oder eine, die sich nicht lesen lässt, zählt als Nein: `rdc` öffnet dann keine Verbindung für Nutzungsdaten. Ein Skript, ein CI-Job oder ein KI-Agent wird nie gefragt, und `rdc telemetry on` weist sie ab. Die Umgebungsvariablen `REDIACC_TELEMETRY_DISABLED=1` und `CI` halten Nutzungsdaten auch nach einem Ja ausgeschaltet.

Der Rediacc-Agent auf einem Server sendet Nutzungsdaten nur, wenn der Inhaber der Organisation das in den Organisationseinstellungen des Portals erlaubt hat. Startet `rdc` den Agenten, muss auch die Antwort auf dem Gerät Ja sein. Dieselbe Seite schaltet Nutzungsdaten für alle Computer der Organisation und die Statistik der gehosteten Konsole aus.

Der Schalter auf einem Gerät erreicht nicht:

- Andere Personen, andere Benutzerkonten und andere Geräte. Jedes hat seine eigene Antwort.
- Befehle, die in der gehosteten Konsole oder über einen Proxy laufen. Was dort aufgezeichnet wird, steht in der Telemetrie-Richtlinie.
- Arbeit, die schon läuft. Ein Job auf einer Maschine behält die Einstellung, mit der er gestartet wurde, und ein laufender Befehl kann noch sein letztes Leistungsprofil senden.

Geplante Backups und andere Timer auf einer Maschine laufen ohne `rdc` und senden keine Nutzungsdaten.

## Gesperrte Länder

Das Recht der Europäischen Union sperrt Russland, Belarus und Nordkorea für diese Software. Geprüft wird das Land der Netzadresse in diesem Moment. Niemand wird nach der Staatsangehörigkeit gefragt, und es wird nicht nach VPN oder Tor gesucht.

| Gebiet | Download und Updates | Neues Konto | Kostenlose Lizenz | Bezahlte Bestellung |
|------|------|------|------|------|
| Russland, Belarus, Nordkorea | Nein | Nein | Nein | Nein |
| Iran, Syrien, Kuba, die besetzten Teile der Ukraine | Ja | Ja | Ja | Nein |

Eine gesperrte Stelle antwortet mit dem HTTP-Status 451 und einem kurzen Text. Die Dokumentation und der öffentliche Quellcode bleiben überall zugänglich.

Für einen Kunden, der nach Russland, Belarus oder Nordkorea reist:

- Laufende Apps laufen weiter. Installierte Lizenzen bleiben bis zu ihrem eigenen Enddatum gültig, und Server in anderen Ländern erneuern ihre Lizenzen wie gewohnt.
- Die Anmeldung an einem bestehenden Konto funktioniert.
- `rdc update` und eine neue oder erneuerte Lizenz werden mit einer Meldung abgelehnt, die den Grund nennt.

Nach einer irrtümlichen Ablehnung, zum Beispiel wegen einer falschen Netzadresse, schreiben Sie an contact@rediacc.com.

## Verwandte Themen

- [Anforderungen](/de/docs/requirements)
- [Schnellstart](/de/docs/quick-start)
- [Release-Kanäle](/de/docs/release-channels)
- [Tools](/de/docs/tools)
