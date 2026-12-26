---
title: Unterstützte Systeme und Checkpoint-Limits
description: "Unterstützte Betriebssysteme und Kernel-Anforderungen."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: de
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Unterstützte Systeme und Checkpoint-Limits

Remote-Maschinen müssen eines der unten genannten, in der CI getesteten Systeme und einen Kernel **ab 6.1** betreiben. Das Setup lehnt ältere Kernel mit einem klaren Fehler ab. Die Liste entspricht den [Anforderungen](/de/docs/requirements).

## Unterstützte Betriebssysteme

| OS | Mindestversion | Standard-Kernel |
|---|---|---|
| Ubuntu | 24.04 LTS (empfohlen) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kernel 6.1 bringt Speicherverbesserungen, die für große Datastores zählen, und er ist für die Netzwerkisolation erforderlich, die Repositories trennt. Rocky Linux 10 und RHEL 10 werden nicht unterstützt, weil ihr Standard-Kernel ohne ein Speichermodul ausgeliefert wird, das Rediacc benötigt. Oracle Linux 10 funktioniert, weil sein Unbreakable Enterprise Kernel es enthält.

Alle fünf Systeme bieten die Kernel-Funktionen, die Rediacc benötigt, darunter cgroups v2. Landlock ist erforderlich: Rediacc lehnt Shells mit Repository-Schlüsseln und Übertragungen ab, wenn die Sandbox-Prüfung es nicht als verfügbar meldet. Vier Systeme aktivieren Landlock standardmäßig. Bei Oracle Linux 10 muss es zur Boot-Liste `lsm=` hinzugefügt werden. Siehe [Anforderungen](/de/docs/requirements).

## Limits bei Checkpoint und Wiederherstellung

`--checkpoint` wird in dieser Version nicht akzeptiert. Die App startet von ihrem Datenträger aus. Was das für eine App bedeutet, steht unter [Regeln für die Live-Migration](/de/docs/rules-of-rediacc-criu).

## Verwandte Themen

- [Anforderungen](/de/docs/requirements)
- [Limits & Kontingente](/de/docs/limits)
