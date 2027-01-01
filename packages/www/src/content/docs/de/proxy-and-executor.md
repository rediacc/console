---
title: Proxy & Executor
description: Wie Befehle aus dem Browser und von Thin-Clients über einen Befehlsdienst laufen, der seine Identität nachweist, bevor etwas an ihn gesendet wird
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: de
sourceHash: "fdd407b762b26c62"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Proxy & Executor

Standardmäßig läuft `rdc` auf der Maschine des Operators mit dessen Config und SSH-Schlüsseln und verbindet sich direkt mit Servern. Das Proxy-Modell teilt das in zwei Teile: einen Thin-Client und einen **Befehlsdienst** (den Executor), der die Arbeit ausführt. Die Schaltfläche Run der [Web-Konsole](/de/docs/web-console) und das Flag `--proxy` der CLI sind beide Thin-Clients und sprechen dasselbe Protokoll.

## Befehlsabsicht

Ein Thin-Client sendet die Kennung des Befehls (seinen Pfad im CLI-Vertrag, zum Beispiel `repo up`) und seine Parameter. Der Befehlsdienst löst den Befehl im selben Vertrag auf und führt ihn über seine eigene SSH-Verbindung aus. Die Ausgabe wird an den Client zurückgestreamt.

Der Befehlsdienst ist die CLI, die mit `rdc serve` als Server gestartet wird, in einer von zwei Platzierungen:

- **`--mode daemon`** läuft auf einem Host, den die Organisation kontrolliert, und registriert sich wie jede CLI (siehe [Registrierung und Synchronisierung](/de/docs/config-storage-sync)). SSH verlässt das Netzwerk der Organisation nie, und kein Rediacc-System sieht ein Secret. Er braucht `REDIACC_TOKEN`, gesetzt auf ein Konto-Token mit den Scopes `proxy:exec` und `audit:write`, das ein Owner oder Admin erstellt hat, und lauscht auf `127.0.0.1`, solange `--host` nichts anderes sagt. Eine Nicht-Loopback-Adresse wird abgelehnt, es sei denn, `--tls-cert` und `--tls-key` sind angegeben. Dann liefert der Daemon HTTPS aus, sodass Bearer-Tokens nie unverschlüsselt über ein Netzwerk gehen.
- **`--mode container`** läuft in einem Container, den Rediacc in jeder Region hostet, mit einem eigenen für jede Organisation. Er speichert keinen Config-Schlüssel. Er öffnet Teile der Config in seinem Arbeitsspeicher, während er arbeitet: [was er öffnet, und für wie lange](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Gehostete Sitzungen

Der gehostete Befehlsdienst erhält nie den Organisationsschlüssel.

1. **Nachgewiesene Identität.** Der Dienst signiert sein Sitzungsangebot, und der Browser oder die CLI prüft die Signatur gegen Schlüssel, die im Client eingebaut sind. Ein umgeschriebenes Angebot besteht die Prüfung nicht, und nichts wird dorthin gesendet.
2. **Gebundene Sitzung.** Material, das für eine Sitzung, Organisation und ein Ziel gesendet wird, lässt sich in keiner anderen öffnen.
3. **Schlüssel für Teile der Config.** Für jeden Befehl sendet der Client den Befehl, seine Freigabe und die Schlüssel der Config-Teile, die der Dienst dafür öffnet. Der Dienst hält diese Teile, bis der Befehl beendet ist. Für den KI-Chat, geplante Läufe und Remote-MCP gelten [eigene Regeln](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Versiegelte Ausgabe.** Die Ausgabe kommt verschlüsselt zurück, sodass der Account-Server und der Edge nur Chiffretext transportieren.
5. **Limits.** Eine Sitzung endet nach 30 Minuten Leerlauf, spätestens nach 8 Stunden und wenn die Config im Browser sperrt.

Eine Sitzung gehört zu einem Grant und einem Team. Ein Benutzer in zwei Teams erhält zwei Sitzungen mit zwei Configs, und die Config des einen Teams wird nie an das andere ausgeliefert. Ein Grant gilt 30 Minuten ab seiner letzten Verwendung. Kennt der Executor eine Sitzung nicht mehr (`EXECUTOR_SESSION_UNKNOWN`, zum Beispiel nach einem Neustart), öffnet die CLI eine neue und wiederholt den Befehl einmal.

Gefährliche Befehle tragen eine Freigabe, die mit dem Freigabeschlüssel des Mitglieds genau für diesen Befehl signiert ist, und der Dienst führt jede Freigabe einmal aus. Arbeit ohne Aufsicht, etwa geplante Routinen und Agenten-Grants, erhält die Maschinen und Repositories, die dafür freigegeben sind, mit dem SSH-Schlüssel, den Einstellungen und dem Zustandsteil der Config.

## Konfigurationsänderungen

Ein Befehl, der der Konfiguration ein Repository hinzufügt, etwa `repo create` oder `repo fork`, speichert die Änderung im Konfigurationsspeicher, bevor er eine Maschine anfasst. `repo delete` arbeitet zuerst auf der Maschine und ändert die Konfiguration danach. Lässt sich diese Änderung nicht speichern, bleibt der Eintrag bestehen, und ein zweites `rdc repo delete` ohne `--proxy` bereinigt ihn. Der gehostete Dienst hat keinen Schlüssel, mit dem sich eine Config speichern ließe. Er gibt die Änderung zurück, und der Browser oder `rdc` prüft und speichert sie, im Rahmen dessen, was das Team des Mitglieds ändern darf. Eine gleichzeitige Änderung von einem anderen Gerät wird zusammengeführt und erneut versucht. Eine Änderung über Remote-MCP wartet versiegelt, bis eine Person sie im Browser freigibt. Lässt sich ein neues Repository nicht speichern, bricht der Befehl vor jeder Arbeit an Maschinen ab und meldet `CONFIG_WRITE_UNAVAILABLE` oder `CONFIG_WRITE_FAILED`, sodass kein Volume und kein Fork ohne Konfigurationseintrag existiert. Ein Timeout oder ein abgebrochener Stream entfernt nie den Eintrag eines Repositorys, dessen Job noch laufen könnte. Ein ändernder Befehl scheitert außerdem mit `AUDIT_UNAVAILABLE`, wenn sich sein Audit-Ereignis nicht zustellen lässt.

## Was über einen Proxy laufen kann

Jeder Befehl im Vertrag trägt ein Flag `proxyCapable`, und der Befehlsdienst setzt es durch, unabhängig davon, was der Client sendet.

| Befehlsart | Proxy-fähig |
|---|:---:|
| Maschinenebene, nicht interaktiv (Deployment, Backup, Status, Logs) | Ja |
| Config-Ebene, im Vertrag für die Fernausführung markiert (etwa `config show`, `config set`, `machine add`) | Ja |
| Config-Ebene, nicht markiert (etwa `config edit`; die Web-Konsole leitet diese an ihren Config-Editor) | Nein |
| Interaktiv (Terminals, VS-Code-Sitzungen) | Nein, es gibt kein TTY |
| Clientseitige Übertragungen wie `rdc repo sync` | Nein, der Executor hat keinen Zugriff auf die Dateien des Clients |

Die Web-Konsole liest dasselbe Flag, um zu entscheiden, ob ein Befehl eine Schaltfläche Run erhält.

## Passkey-Freigabe mit `--proxy`

Braucht ein Befehl einen Passkey, etwa für eine Änderung an einer Original-App, gibt `rdc --proxy` den Link zur Freigabeseite, einen QR-Code und einen Abgleichcode aus und wartet. Die Seite zeigt denselben Abgleichcode; beide werden vor dem Bestätigen verglichen. Die Freigabe gilt für genau diesen Befehl, der dann einmal läuft. Ein Befehl, der eine Rückfrage stellt, endet, ohne etwas zu ändern. Ein Ja startet einen neuen Lauf mit eigener Freigabe. Manche Befehle lassen sich so nicht freigeben und werden abgelehnt, darunter solche, die keinen Server nennen, etwa für einen Cluster oder Datastore, und `rdc repo migrate`. Ein KI-Agent oder ein Skript ohne Terminal wird nicht gefragt.

## Bekannte Maschinen und Zugriff

Der Befehlsdienst lehnt eine Maschine ohne festgehaltene Host-Identität ab (`SSH_HOST_KEY_UNPINNED`). Halten Sie sie einmal mit `rdc machine scan-keys <machine>` fest oder bestätigen Sie den Fingerabdruck in der Web-Konsole. Maschinen-Pässe, Einschränkungen der Quelladressen und ihre Fehler stehen unter [Zugriff und Maschinen-Pässe](/de/docs/proxy-and-executor-access).

## Jobs

Jeder Befehl der Maschinenebene läuft als Job auf der Maschine, sodass eine unterbrochene Verbindung die Arbeit nie stoppt. Kurze Jobs liefern ihr Ergebnis in derselben Anfrage, längere liefern eine Job-ID, die man abfragt oder auf die man wartet. Siehe [Jobs, Tickets und Polling](/de/docs/proxy-and-executor-jobs).

## Verwandte Themen

- [Web-Konsole](/de/docs/web-console)
- [Config Storage](/de/docs/config-storage)
- [Sicherheitsmodell](/de/docs/security-model)
