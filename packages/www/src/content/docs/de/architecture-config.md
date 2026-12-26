---
title: Konfigurationsstruktur
description: Die Config-Datei der CLI, was jeder Abschnitt enthält und wie man sie sicher bearbeitet
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: de
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Konfigurationsstruktur

Jede Config ist eine JSON-Datei in `~/.config/rediacc/`. Die Standard-Config heißt `rediacc.json`, eine benannte Config verwendet ihren Namen als Dateinamen (`production.json`). Die Felder sind nach Zweck gruppiert, und das oberste `schemaVersion` (derzeit `3`) lässt die CLI Dateien ablehnen, die sie nicht versteht.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Abschnitte

| Abschnitt | Inhalt |
|---|---|
| `id`, `version` | Eine feste UUID und ein Zähler, der mit jeder Änderung steigt und dazu dient, gleichzeitige Bearbeitungen im Config-Store zu erkennen |
| `defaults` | Nicht sensible Standardwerte wie `machine`, `language` und `universalUser` |
| `credentials` | Das SSH-Schlüsselpaar mit Known Hosts und das DNS-API-Token |
| `resources.machines` | SSH-Verbindungsdetails pro Maschine |
| `resources.repositories` | GUID und Datenträgerschlüssel jedes Repositorys |
| `resources.backupStrategies` | Zeitplan, Modus, Aufbewahrung und Ziele |
| `infra` | Zertifikats- und DNS-Einstellungen |
| `encryption.mode` | `plaintext` (Standard) oder `master-password` |
| `remote` | Nur vorhanden, wenn die Config mit dem [verschlüsselten Config-Store](/de/docs/config-storage) synchronisiert wird |

Bei `master-password` wird jedes Secret einzeln verschlüsselt, und eine Abfrage erscheint nur, wenn ein Befehl ein Secret liest, sodass `rdc machine list` nie fragt.

## Sicher bearbeiten

Bevorzugen Sie die CLI gegenüber einem Texteditor.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` ändert einen einzelnen Wert. Sensible Felder brauchen `--current`, womit der alte Wert als bekannt nachgewiesen wird.
- Ein Secret steht nie in der Befehlszeile. `-` liest es von stdin, sodass es weder in der Shell-Historie noch in der Prozessliste landet. Ein Aufruf liest einen Wert, daher entfernt `config field unset` zuerst den alten, und `--current null` sagt dann, dass keiner vorhanden ist. Ein Wert, der kein Secret ist, etwa ein Port, darf in der Befehlszeile stehen.
- `config edit` öffnet einen Editor mit geschwärzten Werten für Menschen. `--dump` gibt eine schreibgeschützte Kopie aus, die sich für Skripte und Agenten eignet.
- `config audit` listet jede Änderung, Ablehnung und Freigabe auf.

Die Datei enthält SSH-Schlüssel, Datenträgerschlüssel und Token und wird daher mit den Rechten `0600` geschrieben. Geben Sie sie nie weiter und checken Sie sie nie ein. Sensible Felder werden [standardmäßig geschwärzt](/de/docs/ai-agents-safety) und erscheinen nur mit `--reveal` an einem interaktiven Terminal im Klartext.

## Synchronisierte Configs

Eine synchronisierte Config sendet nur verschlüsselte Inhalte, und der Server lehnt einen Schreibvorgang ab, der einen sensiblen Wert ändern will, ohne den alten nachzuweisen, oder der ein geschütztes Feld entfernt. Siehe [Config-Storage-Sicherheit](/de/docs/config-storage-security) und das [Sicherheitsmodell](/de/docs/security-model).

## Verwandte Themen

- [Architektur](/de/docs/architecture)
- [Config Storage](/de/docs/config-storage)
- [Registrierung und Synchronisierung](/de/docs/config-storage-sync)
