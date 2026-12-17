---
title: "Maschineneinrichtung"
description: "Eine Config anlegen, einen Server registrieren und ihn für verschlüsselte Repositories bereitstellen."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: de
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Maschineneinrichtung

Eine Maschine ist ein Server, der Repositories hostet. Ihre Einrichtung braucht drei Befehle: eine Config anlegen, den Server registrieren und ihn bereitstellen. Öffentlicher Datenverkehr, Speicher-Backends und Cloud-Bereitstellung sind optional und auf eigenen Seiten beschrieben.

## Eine Config anlegen

Eine Config ist eine benannte Datei mit SSH-Einstellungen, Maschinen und Repository-Zuordnungen. Sie liegt in `~/.config/rediacc/<name>.json`, die Standard-Config ist `rediacc.json` und wird bei der ersten Nutzung automatisch angelegt.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>` überschreibt, wo der Rediacc-Agent auf Remote-Maschinen liegt. Um den Schlüssel später zu wechseln, führen Sie `rdc config ssh set --key <path>` aus.

## Eine Maschine hinzufügen

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Option | Beschreibung |
|--------|-------------|
| `--ip <address>` | IP-Adresse oder Hostname des Servers |
| `--user <username>` | SSH-Benutzer, der `sudo`-Rechte braucht |
| `--port <port>` | SSH-Port, standardmäßig `22` |

Der Befehl ruft die SSH-Host-Schlüssel des Servers ab. Nach einer Neuinstallation des Servers aktualisieren Sie sie mit `rdc machine scan-keys server-1`. Registrierte Maschinen listen Sie mit `rdc machine list` auf.

## Die Maschine bereitstellen

```bash
rdc machine setup server-1
```

Der Befehl installiert den passenden Rediacc-Agenten, Docker, containerd und die Werkzeuge für die Festplattenverschlüsselung, legt den Systembenutzer `rediacc` an und bereitet den Datastore vor, der verschlüsselte Repositories hält. Er lässt sich gefahrlos erneut ausführen.

| Option | Beschreibung |
|--------|-------------|
| `--datastore-path <path>` | Datastore-Verzeichnis auf dem Server, standardmäßig `/mnt/rediacc` |
| `--datastore-size <size>` | Zuzuweisender Plattenanteil, standardmäßig `95%`, akzeptiert `50G` oder `1T` |
| `--offline` | Air-Gapped-Einrichtung: keine Aufrufe des Paketmanagers, Docker und seine Werkzeuge müssen also bereits installiert sein |
| `--no-converge` | Den Neustart von Repository-Daemons überspringen, die ein älteres Runtime-Layout nutzen |
| `--debug` | Ausführliche Ausgabe |

Datastore-Backends und Größenänderung stehen unter [Datastores](/de/docs/setup-datastore).

## Die Verbindung prüfen

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Der erste Befehl führt einen Befehl über SSH aus. `rdc doctor` prüft die lokale Toolchain, den SSH-Schlüssel und die Config. Fehler werden unter [Fehlerbehebung](/de/docs/troubleshooting) erklärt.

## Infrastrukturkonfiguration

Eine Maschine, die öffentlichen Datenverkehr bedient, braucht eine Basis-Domain, öffentliche Adressen und einen TLS-Kontakt. Sie werden mit `rdc machine infra set` gesetzt und mit `rdc machine infra push` gepusht. Optionen und das DNS-Verhalten stehen unter [Einrichtung des öffentlichen Datenverkehrs](/de/docs/setup-infrastructure).

## Mehrere Configs

Halten Sie pro Umgebung eine Config und wählen Sie sie bei jedem Befehl mit `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` gibt die aktive Config aus. Die Umgebungsvariable `REDIACC_CONFIG` wählt eine für eine ganze Shell.

## Verwandte Themen

- [Datastores](/de/docs/setup-datastore) für lokalen und Ceph-Speicher
- [Einrichtung des öffentlichen Datenverkehrs](/de/docs/setup-infrastructure) für Domains, TLS und DNS
- [Cloud-Bereitstellung](/de/docs/setup-cloud-provisioning), um Server bei einem Anbieter anzulegen
- [Anforderungen](/de/docs/requirements) für unterstützte Server-Betriebssysteme
- [Repositories](/de/docs/repositories) für den nächsten Schritt
