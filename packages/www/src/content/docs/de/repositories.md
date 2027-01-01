---
title: "Repositories"
description: "Verschlüsselte Repositories auf Remote-Maschinen anlegen, einbinden, auflisten, forken und löschen."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: de
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repositories

Ein Repository ist eine verschlüsselte, isolierte Einheit auf einer Remote-Maschine, mit einem eigenen Schlüssel, der in der Config des Kunden aufbewahrt wird. Nach dem Einbinden bietet es ein isoliertes Dateisystem für Anwendungsdaten, einen eigenen Docker-Daemon getrennt von dem des Hosts und einen privaten Netzwerkbereich mit einer eigenen Adresse für jeden Dienst.

## Ein Repository anlegen

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` und `--size` (zum Beispiel `5G` oder `50G`) sind erforderlich. Der Befehl erzeugt die Werte des Repositorys, darunter:

- **Repository-GUID**: identifiziert das Repository auf der Maschine.
- **Datenträgerschlüssel**: die Passphrase, die den Datenträger des Repositorys und seine Backups öffnet. Er wird in der Config des Kunden im Feld `credential` aufbewahrt und nicht auf der Maschine gespeichert.

> **Bewahren Sie den Datenträgerschlüssel sicher auf.** Ein verlorener Datenträgerschlüssel bedeutet, dass sich die Daten nicht wiederherstellen lassen.

## Einbinden und aushängen

Das Einbinden gehört zum Deployment: `rdc repo up` entschlüsselt und bindet das Repository ein und führt dann sein Rediaccfile aus. Einen eigenen Befehl zum Einbinden gibt es nicht.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` wird in dieser Version nicht akzeptiert. Die App startet von ihrem Datenträger aus. Zum Starten und Stoppen siehe [Dienste](/de/docs/services).

## Status prüfen und auflisten

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Die Liste zeigt eine Spalte `Type`:

| Typ | Bedeutung |
|---|---|
| `grand` | Ein Repository auf oberster Ebene |
| `fork` | Ein Fork eines anderen Repositorys |
| `unknown` | Die CLI kann das Repository nicht einordnen, meist ein Überbleibsel eines unterbrochenen Vorgangs |

Bereinigen Sie unbekannte Einträge mit [`rdc machine prune --prune-unknown`](/de/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Ein Fork ist ein neues, unabhängiges Repository mit eigener GUID und eigenem Netzwerkbereich. Es teilt unveränderte Daten mit seinem Original, ist daher unabhängig von der Größe in Sekunden bereit und belegt zusätzlichen Platz erst, wenn es sich ändert.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Ein Fork beginnt mit dem Datenträgerschlüssel und den Daten des Originals, einschließlich der in Dateien gespeicherten Zugangsdaten. Siehe [Was Rediacc nicht isoliert](/de/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Secrets, GPU-Freigaben und Privilegien-Freigaben werden nicht kopiert. Ein Fork startet ohne sie. Siehe [Secrets](/de/docs/repositories-secrets).
- `--no-wait` kehrt zurück, sobald die Container gestartet sind. Verfolgen Sie den Fortschritt mit `rdc machine status <machine> --containers`.

Wie man Forks wie Git-Commits einfriert, benennt und zusammenführt, steht unter [Git-ähnliches Branching](/de/docs/repo-branching).

## Eigentümerschaft korrigieren

Von einer Workstation hochgeladene Dateien behalten die Eigentümerschaft des lokalen Benutzers. Übergeben Sie sie an den universellen Benutzer `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` setzt einen anderen Eigentümer. `--root-owned` übergibt Dateien von root an diesen Eigentümer, mit `--dry-run` zur Vorschau und `--undo` zum Zurücknehmen. Wann man es nutzt, zeigt der [Migrationsleitfaden](/de/docs/migration).

## Validieren und eine Vorlage anwenden

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` prüft die Dateisystemintegrität. `template list` zeigt die verfügbaren Vorlagen.

## Löschen

```bash
rdc repo delete my-app
```

Eine App wird gestoppt, und ihre Maschine behält den Datenträger mindestens 7 Tage. Bis dahin lässt sie sich mit ihren Daten, ihren Secrets und ihren Cloud-Backups zurückholen:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Ein Fork wird sofort gelöscht, und seine Daten lassen sich nicht zurückholen. Ein Mensch kann auch eine App sofort löschen, mit `--now` am Terminal. Ein KI-Agent kann das nicht.

Fügen Sie `--dry-run` für eine Vorschau hinzu. Fügen Sie mit `--now` zusätzlich `--purge-backups` hinzu, um die Cloud-Backups der App nach der Frist für die [verzögerte Zerstörung](/de/docs/backup-restore-retention#delayed-destruction), standardmäßig 7 Tage, löschen zu lassen, statt sie ablaufen zu lassen.

## Verwandte Themen

- [Speicher und Dimensionierung](/de/docs/repositories-storage): Größe ändern, Trim und automatisches Wachstum
- [Ressourcenlimits](/de/docs/repositories-limits): Arbeitsspeicher, CPU, E/A und RAM-Volume
- [Secrets](/de/docs/repositories-secrets): Zugangsdaten zur Bereitstellungszeit
- [Ein Repository verschieben](/de/docs/repositories-migrate): wie ein Umzug abläuft, und Aufräumen
- [Dienste](/de/docs/services)
