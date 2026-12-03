---
title: "Repositories"
description: "LUKS-verschlüsselte Repositories auf Remote-Maschinen anlegen, einbinden, auflisten, forken und löschen."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: de
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Repositories

Ein Repository ist ein LUKS-verschlüsseltes Disk-Image auf einer Remote-Maschine. Nach dem Einbinden bietet es ein isoliertes Dateisystem für Anwendungsdaten, einen eigenen Docker-Daemon getrennt von dem des Hosts und einen privaten Bereich von Loopback-IPs für seine Dienste.

## Ein Repository anlegen

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` und `--size` (zum Beispiel `5G` oder `50G`) sind erforderlich. Der Befehl gibt drei erzeugte Werte aus:

- **Repository-GUID**: identifiziert das verschlüsselte Image auf der Maschine.
- **Credential**: die Passphrase, die das Image entsperrt. Sie wird in der lokalen CLI-Config gehalten und nicht auf der Maschine gespeichert.
- **Netzwerk-ID**: wählt das Loopback-Subnetz des Repositorys.

> **Bewahren Sie das Credential sicher auf.** Ein verlorenes Credential bedeutet, dass sich die Daten nicht wiederherstellen lassen.

## Einbinden und aushängen

Das Einbinden gehört zum Deployment: `rdc repo up` entschlüsselt und bindet das Repository ein und führt dann sein Rediaccfile aus. Einen eigenen Befehl zum Einbinden gibt es nicht.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` erstellt vor dem Aushängen einen CRIU-Checkpoint der Container mit dem Label `rediacc.checkpoint=true`. Zum Starten und Stoppen siehe [Dienste](/de/docs/services).

## Status prüfen und auflisten

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Die Liste zeigt eine Spalte `Type`:

| Typ | Bedeutung |
|---|---|
| `grand` | Ein Repository auf oberster Ebene |
| `fork` | Ein Copy-on-Write-Fork eines anderen Repositorys |
| `unknown` | Die CLI kann das Repository nicht einordnen, meist ein Überbleibsel eines unterbrochenen Vorgangs |

Bereinigen Sie unbekannte Einträge mit [`rdc machine prune --prune-unknown`](/de/docs/pruning#phase-3---prune-unknown-surgical).

## Fork

Ein Fork ist ein neues Repository mit eigener GUID und Netzwerk-ID, das die Daten des Originals per Copy-on-Write teilt. Das Forken dauert bei jeder Größe etwa gleich lang.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Ein Fork teilt das Credential und die Daten auf der Platte des Originals, auch in Dateien gespeicherte Zugangsdaten. Siehe [Was Rediacc nicht isoliert](/de/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Secrets, GPU-Freigaben und Privilegien-Freigaben werden nicht kopiert. Ein Fork startet ohne sie. Siehe [Secrets](/de/docs/repositories-secrets).
- `--no-wait` kehrt zurück, sobald die Container gestartet sind. Verfolgen Sie den Fortschritt mit `rdc machine status <machine> --containers`.

Wie man Forks wie Git-Commits einfriert, benennt und zusammenführt, steht unter [Git-ähnliches Branching](/de/docs/repo-branching).

## Eigentümerschaft korrigieren

Von einer Workstation hochgeladene Dateien kommen mit der lokalen UID an. Setzen Sie sie auf den universellen Benutzer (UID 7111):

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` setzt einen anderen Eigentümer. `--root-owned` übergibt Dateien von root an diesen Eigentümer, mit `--dry-run` zur Vorschau und `--undo` zum Zurücknehmen. Wann man es nutzt, zeigt der [Migrationsleitfaden](/de/docs/migration).

## Validieren und eine Vorlage anwenden

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` prüft die Dateisystemintegrität. `template list` zeigt die verfügbaren Vorlagen.

## Löschen

```bash
rdc repo delete my-app
```

Das Löschen zerstört das verschlüsselte Image und lässt sich nicht rückgängig machen. Der Config-Eintrag eines Forks wird archiviert und lässt sich mit `rdc repo admin archive restore` wiederherstellen. Bei einem Grand-Repository archiviert `--archive-config` den Eintrag ebenfalls. Fügen Sie `--dry-run` für eine Vorschau hinzu oder `--purge-backups`, um seine Cloud-Backups sofort zu löschen, statt sie ablaufen zu lassen.

## Verwandte Themen

- [Speicher und Dimensionierung](/de/docs/repositories-storage): Größe ändern, Trim und automatisches Wachstum
- [Ressourcenlimits](/de/docs/repositories-limits): Arbeitsspeicher, CPU, E/A und RAM-Volume
- [Secrets](/de/docs/repositories-secrets): Zugangsdaten zur Bereitstellungszeit
- [Ein Repository verschieben](/de/docs/repositories-migrate): Live-Migration und Aufräumen
- [Dienste](/de/docs/services)
