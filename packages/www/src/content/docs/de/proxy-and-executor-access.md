---
title: Executor-Zugriff und Maschinen-Pässe
description: Wie Personen und der Befehlsdienst Maschinen erreichen und wie man die Adressen einschränkt, von denen SSH-Schlüssel sich verbinden dürfen
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: de
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Executor-Zugriff und Maschinen-Pässe

Personen und der Befehlsdienst erreichen Maschinen mit kurzlebigen Pässen, und eine Organisation kann die Netzwerkadressen einschränken, von denen sich jeder SSH-Schlüssel verbinden darf. Das Ausführungsmodell beschreibt [Proxy & Executor](/de/docs/proxy-and-executor).

## Maschinen-Pässe

Ein Maschinen-Pass ist ein SSH-Zertifikat mit etwa 8 Stunden Gültigkeit, signiert von einer Autorität, die die Admins der Organisation halten. Maschinen vertrauen der Autorität, nicht einzelnen Schlüsseln. Ein entferntes Mitglied verliert den Maschinenzugriff, wenn der Pass abläuft, oder sofort über die Notabschaltung.

## Eine Host-Identität festhalten

Der Befehlsdienst verbindet sich nur mit Maschinen mit festgehaltenem Host-Schlüssel. Ein geänderter Host-Schlüssel wird abgelehnt, bis ein Admin den neuen bestätigt.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` zeigt den Scan, ohne ihn festzuhalten. Die Web-Konsole bietet denselben Schritt und zeigt den Fingerabdruck zur Bestätigung an.

## Quelladressen einschränken

Der Abschnitt `access` der Config enthält erlaubte IPv4- und IPv6-Bereiche für SSH-Schlüssel, config-weit, pro Schlüssel oder pro Maschine gesetzt. Eine Maschine akzeptiert einen Schlüssel dann nur von den Adressen, von denen sich ihr Executor verbindet.

1. Registrieren Sie einen Schlüssel mit den Bereichen des gehosteten Executors:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Die beiden Bereiche sind beobachtete Egress-Bereiche des gehosteten Executors, keine veröffentlichte Liste, sie können sich also ändern.

2. Weisen Sie den Schlüssel einer Maschine zu:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` und `--clear-ranges` passen die Bereiche für diese Maschine an.

3. Zeigen Sie die Vorschau und schreiben Sie dann die Zugriffszeilen auf die Maschine:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Lesen Sie die geltenden Zeilen mit `rdc machine access show <machine>`.

`machine setup` wendet die Zugriffszeilen erneut an, sodass eine neu aufgebaute Maschine ihre Einschränkungen zurückerhält.

## Abgelehnte Pushes

| Fehler | Bedeutung | Maßnahme |
|---|---|---|
| `ACCESS_LOCKOUT` | Der Push würde die aktuelle SSH-Sitzung aussperren, weil ihre Adresse außerhalb der Bereiche des verwendeten Schlüssels liegt. Es wird nichts geschrieben. | Die aktuelle Adresse zu den Bereichen hinzufügen oder von einer erlaubten Adresse pushen |
| `ACCESS_FILE_CHANGED` | Die Datei hat sich in der Zwischenzeit auf der Maschine geändert. Es wurde nichts angewendet. | Den Push wiederholen |

## Verwandte Themen

- [Proxy & Executor](/de/docs/proxy-and-executor)
- [Sicherheitsmodell](/de/docs/security-model)
- [Web-Konsole](/de/docs/web-console)
