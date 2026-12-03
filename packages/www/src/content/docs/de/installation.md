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
sourceHash: "eb7deb7b51ab8f8d"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Installation

`rdc` ist das einzige Werkzeug, das von Hand installiert wird, und es läuft auf der Workstation. Die Binärdatei für den Server, `renet`, wird von `rdc machine setup` hochgeladen. Wählen Sie unten eine Installationsmethode und prüfen Sie sie dann mit `rdc --version`.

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

Befehle, die eine Maschine ändern, etwa Deployments, Backups und `rdc machine setup`, installieren zuvor das passende `renet` darauf. Ändert sich die Binärdatei, startet der Route-Server in ein bis zwei Sekunden neu. Routen werden weiter aus ihrer letzten Konfiguration bedient, bestehende Verbindungen sind nicht betroffen, und Anwendungs-Container bleiben unberührt. Reine Lesebefehle ersetzen die Binärdatei nie und geben eine Warnung aus, wenn die Versionen abweichen.

Den Neustart überspringen Sie mit `--skip-router-restart` oder `REDIACC_SKIP_ROUTER_RESTART=1`.

## Verwandte Themen

- [Anforderungen](/de/docs/requirements)
- [Schnellstart](/de/docs/quick-start)
- [Release-Kanäle](/de/docs/release-channels)
- [Tools](/de/docs/tools)
