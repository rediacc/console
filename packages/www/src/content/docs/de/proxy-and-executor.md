---
title: Proxy & Executor
description: Wie Befehle aus dem Browser und von Thin-Clients über einen Befehlsdienst laufen, der seine Identität nachweist und nur sieht, was jeder Befehl braucht
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: de
sourceHash: "8747c407e1d6d491"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Proxy & Executor

Standardmäßig läuft `rdc` auf der Maschine des Operators mit dessen Config und SSH-Schlüsseln und verbindet sich direkt mit Servern. Das Proxy-Modell teilt das in zwei Teile: einen Thin-Client und einen **Befehlsdienst** (den Executor), der die Arbeit ausführt. Die Schaltfläche Run der [Web-Konsole](/de/docs/web-console) und das Flag `--proxy` der CLI sind beide Thin-Clients und sprechen dasselbe Protokoll.

## Befehlsabsicht

Ein Thin-Client sendet die Kennung des Befehls (seinen Pfad im CLI-Vertrag, zum Beispiel `repo up`) und seine Parameter. Der Befehlsdienst löst den Befehl im selben Vertrag auf und führt ihn über seine eigene SSH-Verbindung aus. Die Ausgabe wird an den Client zurückgestreamt.

Der Befehlsdienst ist die CLI, die mit `rdc serve` als Server gestartet wird, in einer von zwei Platzierungen:

- **`--mode daemon`** läuft auf einem Host, den die Organisation kontrolliert, und registriert sich wie jede CLI (siehe [Registrierung und Synchronisierung](/de/docs/config-storage-sync)). SSH verlässt das Netzwerk der Organisation nie, und kein Rediacc-System sieht ein Secret.
- **`--mode container`** läuft in einem Container mit Schlüssel der Organisation, der pro Region gehostet wird. Er hält keinen Config-Schlüssel und erhält nur, was jeder Befehl braucht.

## Gehostete Sitzungen

Der gehostete Befehlsdienst erhält nie den Organisationsschlüssel.

1. **Nachgewiesene Identität.** Der Dienst signiert sein Sitzungsangebot, und der Browser oder die CLI prüft die Signatur gegen Schlüssel, die im Client eingebaut sind. Ein umgeschriebenes Angebot besteht die Prüfung nicht, und nichts wird dorthin gesendet.
2. **Gebundene Sitzung.** Material, das für eine Sitzung, Organisation und ein Ziel gesendet wird, lässt sich in keiner anderen öffnen.
3. **Material pro Befehl.** Für jeden Befehl sendet der Client den Befehl, seine Freigabe und nur die Secrets, die er braucht, etwa die Adresse und den SSH-Schlüssel der Zielmaschine. Der Dienst verwirft sie, wenn der Befehl endet.
4. **Versiegelte Ausgabe.** Die Ausgabe kommt verschlüsselt zurück, sodass der Account-Server und der Edge nur Chiffretext transportieren.
5. **Limits.** Eine Sitzung endet nach 30 Minuten Leerlauf, spätestens nach 8 Stunden und wenn die Config im Browser sperrt.

Gefährliche Befehle tragen eine Freigabe, die mit dem Freigabeschlüssel des Mitglieds genau für diesen Befehl signiert ist, und der Dienst führt jede Freigabe einmal aus. Arbeit ohne Aufsicht, etwa geplante Routinen und Agenten-Grants, erhält nur die Maschinen und Repositories, die dafür freigegeben sind. Host-lokale Laufzeitdaten in einer Config erreichen den Dienst nie.

## Was über einen Proxy laufen kann

Jeder Befehl im Vertrag trägt ein Flag `proxyCapable`, und der Befehlsdienst setzt es durch, unabhängig davon, was der Client sendet.

| Befehlsart | Proxy-fähig |
|---|:---:|
| Maschinenebene, nicht interaktiv (Deployment, Backup, Status, Logs) | Ja |
| Config-Ebene (die Web-Konsole leitet sie an ihren Config-Editor) | Nein |
| Interaktiv (Terminals, VS-Code-Sitzungen) | Nein, es gibt kein TTY |
| Clientseitige Übertragungen wie `rdc repo sync` | Nein, der Executor hat keinen Zugriff auf die Dateien des Clients |

Die Web-Konsole liest dasselbe Flag, um zu entscheiden, ob ein Befehl eine Schaltfläche Run erhält.

## Bekannte Maschinen und Zugriff

Der Befehlsdienst lehnt eine Maschine ohne festgehaltene Host-Identität ab (`SSH_HOST_KEY_UNPINNED`). Halten Sie sie einmal mit `rdc machine scan-keys <machine>` fest oder bestätigen Sie den Fingerabdruck in der Web-Konsole. Maschinen-Pässe, Einschränkungen der Quelladressen und ihre Fehler stehen unter [Zugriff und Maschinen-Pässe](/de/docs/proxy-and-executor-access).

## Jobs

Jeder Befehl der Maschinenebene läuft als Job auf der Maschine, sodass eine unterbrochene Verbindung die Arbeit nie stoppt. Kurze Jobs liefern ihr Ergebnis in derselben Anfrage, längere liefern eine Job-ID, die man abfragt oder auf die man wartet. Siehe [Jobs, Tickets und Polling](/de/docs/proxy-and-executor-jobs).

## Verwandte Themen

- [Web-Konsole](/de/docs/web-console)
- [Config Storage](/de/docs/config-storage)
- [Sicherheitsmodell](/de/docs/security-model)
