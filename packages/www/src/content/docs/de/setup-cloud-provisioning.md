---
title: "Cloud-Bereitstellung"
description: "Server bei einem Cloud-Anbieter über die rdc-CLI anlegen und zerstören, einschließlich Einrichtung und Proxy-Konfiguration."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: de
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# Cloud-Bereitstellung

Statt einen Server von Hand anzulegen, registrieren Sie einmal einen Cloud-Anbieter und lassen `rdc machine provision` die virtuelle Maschine anlegen, registrieren und einrichten. Die Bereitstellung läuft über [OpenTofu](https://opentofu.org/), das auf der Workstation installiert sein muss.

## Vorbereiten

1. Installieren Sie OpenTofu von [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registrieren Sie einen SSH-Schlüssel in der Config, damit neue Server ihm vertrauen:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exportieren Sie das API-Token des Anbieters in eine Umgebungsvariable. Das Token wird nie auf der Kommandozeile übergeben.

## Einen Anbieter hinzufügen

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Option | Beschreibung |
|--------|-------------|
| `--provider <source>` | Bekannter Anbieter wie `linode/linode` oder `hetznercloud/hcloud`. Nur wenige sind getestet. Die Einstellungen für AWS, Azure und Google Cloud sind noch nicht getestet |
| `--source <source>` | OpenTofu-Quelle eines eigenen Anbieters, mit `--resource`, `--ipv4-output` und `--ssh-key-attr` zur Zuordnung |
| `--token-env <var>` | Umgebungsvariable, die das API-Token enthält |
| `--region <region>`, `--type <type>`, `--image <image>` | Standardwerte für neue Maschinen |
| `--ssh-user <user>` | SSH-Benutzer, standardmäßig `root` |

Eines von `--provider` oder `--source` ist erforderlich. `rdc provider list` zeigt registrierte Anbieter, und `rdc provider remove <name>` löscht einen.

## Eine Maschine bereitstellen

```bash
rdc machine provision prod-2 --provider my-linode
```

Der Befehl:

1. Legt die virtuelle Maschine an.
2. Wartet auf SSH.
3. Registriert die Maschine in der Config.
4. Installiert den Rediacc-Agenten und seine Abhängigkeiten.
5. Konfiguriert Proxy und DNS und übernimmt die Basis-Domain von Schwestermaschinen, außer `--base-domain` wird angegeben.

`--region`, `--type` und `--image` überschreiben die Standardwerte des Anbieters für eine Maschine. `--no-infra` überspringt den Schritt für Proxy und DNS, und `--debug` gibt ausführliche Ausgaben aus.

## Eine Maschine zurückbauen

```bash
rdc machine deprovision prod-2
```

Der Befehl zerstört die virtuelle Maschine und entfernt sie aus der Config. Er fragt nach einer Bestätigung, außer `--force` wird angegeben, und funktioniert nur für Maschinen, die mit `machine provision` angelegt wurden. `--archive-repos` archiviert die Config-Einträge der auf der Maschine platzierten Repositories, wobei die Zugangsdaten erhalten und wiederherstellbar bleiben.

Der Befehl listet zuerst die Repositories auf der Maschine auf. Er wird abgelehnt, auch mit `--force`, wenn eines davon nicht von der aktuellen Config genannt wird oder wenn sich die Liste nicht lesen lässt, weil das Repository einer anderen Config verloren ginge. Eine Maschine, die nicht mehr existiert oder nicht mehr antwortet, entfernen Sie mit `rdc machine remove prod-2` aus der Config, was nichts zerstört. Existiert der Server noch, löschen Sie ihn danach beim Anbieter.

## Verwandte Themen

- [Maschineneinrichtung](/de/docs/setup) für von Hand angelegte Server
- [Einrichtung des öffentlichen Datenverkehrs](/de/docs/setup-infrastructure) für den Schritt mit Proxy und DNS
- [Backup & Wiederherstellung](/de/docs/backup-restore), um Repositories vor dem Zurückbauen zu schützen
