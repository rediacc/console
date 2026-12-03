---
title: "Server-Referenz"
description: "Verzeichnisaufbau, systemd-Dienste und Alltags-Workflows für die direkte Arbeit auf einem Rediacc-Server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: de
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Server-Referenz

Diese Seite beschreibt, wie ein Rediacc-Server über SSH aussieht: wo Dateien liegen, welche Dienste laufen und wie man gängige Aufgaben erledigt. Die meiste Arbeit erfolgt von einer Workstation mit `rdc`. Der direkte Serverzugriff dient dem Debugging. Die Architektur beschreibt die [Architektur](/de/docs/architecture), den Unterschied zwischen den beiden Werkzeugen [rdc vs renet](/de/docs/rdc-vs-renet).

## Verzeichnisaufbau

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` ist die Netzwerk-ID des Repositorys, die `renet list repositories` anzeigt.

## systemd-Dienste

Jedes Repository hat diese Units:

| Unit | Zweck |
|---|---|
| `rediacc-docker-{id}.service` und `.socket` | Isolierter Docker-Daemon und sein Socket |
| `rediacc-loopback-{id}.service` | Loopback-IP-Aliase |
| `rediacc-k3s-{id}.service` | Cluster-Node (nur auf Cluster-Hosts) |

Von allen Repositories gemeinsam genutzt:

| Unit | Zweck |
|---|---|
| `rediacc-router.service` | Routenerkennung |
| `rediacc-autostart.service` | Bindet Repositories beim Booten ein |
| `rediacc-autostart-reconcile.timer` | Startet alle paar Minuten Autostart-Repositories neu, die ausgefallen sind |

## Gängige Aufgaben

Alle `renet`-Befehle brauchen Root. `renet compose` und `renet docker` brauchen `--` vor den durchgereichten Argumenten.

### Einen Befehl in einem Container ausführen

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Dienste nach einer Konfigurationsänderung neu anlegen

Führen Sie aus dem Verzeichnis aus, das die `docker-compose.yml` enthält:

```bash
sudo renet compose -- up -d
```

Geänderte Container werden neu angelegt.

### Herausfinden, welcher Daemon einen Container ausführt

```bash
renet list containers
```

Derselbe Docker-Socket ist direkt erreichbar mit `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Ein Repository anlegen und starten

1. Legen Sie es an. Repositories sind standardmäßig verschlüsselt:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Fügen Sie `docker-compose.yml`, `Rediaccfile` und `.rediacc.json` zum Mount hinzu.
3. Starten Sie es:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Tipps

- Führen Sie Compose aus dem Verzeichnis aus, das die `docker-compose.yml` enthält.
- Ändern Sie die Slot-Zuweisungen in `.rediacc.json` nach dem Deployment nie.
- Nutzen Sie die Socket-Pfade unter `/run/rediacc/...`, nicht die veralteten unter `/var/run/`.
- Führen Sie hin und wieder `renet prune --dry-run` aus, um verwaiste Netzwerke und IPs zu finden.
- Erstellen Sie vor riskanten Änderungen einen Backup-Snapshot (`rdc backup snapshot`).
- Der Verlust des Passworts eines Repositorys bedeutet den Verlust seiner Daten.

## Verwandte Themen

- [Server-Referenz: Befehle](/de/docs/server-reference-commands)
- [Server-Referenz: Speicher](/de/docs/server-reference-storage)
- [Netzwerk](/de/docs/networking)
- [Hub](/de/docs/hub)
