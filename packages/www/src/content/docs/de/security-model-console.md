---
title: "Sicherheitsmodell: Konsole, Maschinen und Browser"
description: "Wie der Befehlsdienst, Maschinen-Pässe und der Browser Secrets schützen und was kein Entwurf verhindern kann."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: de
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Sicherheitsmodell: Konsole, Maschinen und Browser

Diese Seite behandelt, was einen aus der Web-Konsole ausgeführten Befehl schützt, wie Personen Maschinen erreichen und was der Browser absichert. Das umfassendere Modell steht im [Sicherheitsmodell](/de/docs/security-model).

## Der Befehlsdienst

Der Befehlsdienst führt Befehle für die [Web-Konsole](/de/docs/web-console) aus ([Proxy & Executor](/de/docs/proxy-and-executor)).

- Der Browser verifiziert den signierten Schlüssel des Dienstes, der in der Web-App und der CLI festgelegt ist, bevor er etwas dafür versiegelt.
- Was der Browser versiegelt, ist an die Sitzung, die Organisation und das Ziel gebunden.
- Sitzungen enden nach 30 Minuten Leerlauf und spätestens nach 8 Stunden.
- Jeder Befehl und seine Ausgabe gehen versiegelt zwischen dem Browser und dem Befehlsdienst hin und her, sodass der Kontoserver dazwischen nur Chiffretext transportiert.
- [Der nächste Abschnitt](#what-the-hosted-command-service-opens-and-for-how-long) sagt, was der gehostete Befehlsdienst öffnet.
- Eine Maschine ohne festgehaltene Host-Identität wird abgelehnt, bis ein Admin sie einmal festhält: scannen, dann bestätigen.

## Was der gehostete Befehlsdienst öffnet, und für wie lange

Eine Config wird verschlüsselt gespeichert, in getrennten Teilen. Der Browser oder `rdc` gibt dem gehosteten Befehlsdienst die Schlüssel der Teile, die eine Arbeit öffnet, versiegelt für diesen Dienst. Der Dienst öffnet diese Teile in seinem Arbeitsspeicher. Solange sie geöffnet sind, sind sie innerhalb des Dienstes lesbar. Der gehostete Befehlsdienst erhält nie den Organisationsschlüssel.

| Arbeit | Was der Dienst öffnet | Bis wann |
|---|---|---|
| Befehl auf einer Maschine oder einem Repository | Diese Maschine oder dieses Repository und das, wovon es abhängt, mit den Zugangsdaten und Secrets der Repositories darunter. Immer auch die Grundteile: der Kontoeintrag, die Standardwerte, der SSH-Schlüssel der Config, die Infrastruktur-Einstellungen und der Zustandsteil (Netzwerk-IDs, und er kann Zertifikatsdaten enthalten) und die Liste der Kopien, die rdc auf Maschinen zurückgelassen hat | Der Befehl ist beendet, und ebenso jeder Job, dessen Fortschritt er verfolgt |
| Befehl, der keine Maschine und kein Repository nennt, etwa `repo list` über alle Maschinen | Alle Maschinen, alle Repositories mit ihren Secrets, Datastores, Cluster, Backup-Strategien, Tokens der Cloud-Anbieter und die Grundteile. Nicht der Cloudflare-DNS-Token und nicht die Schlüssel der KI-Anbieter | Wie oben |
| Befehl auf der Config selbst, etwa `config show` oder `config set` | Die gesamte Config, einschließlich der Schlüssel aller KI-Anbieter. Einige wenige dieser Befehle öffnen weniger. `backup store key set` und `backup store key remove` öffnen nur den Schlüssel des Speichers, den sie nennen | Wie oben |
| KI-Chat | Die gesamte Config, mit der der Chat arbeitet: SSH-Schlüssel, Zugangsdaten und Secrets aller Repositories, Tokens der Cloud-Anbieter und der Cloudflare-DNS-Token. Der Eintrag über gelöschte Repositories bleibt im Browser. Das gilt auch für die Schlüssel, mit denen sich in den eigenen Backup-Speichern des Kunden löschen lässt. Von den Schlüsseln der KI-Anbieter nur der gerade verwendete, und keiner bei einem Modell, das Rediacc bereitstellt | Die Antwort ist beendet, und jeder Job und jede Hintergrundaufgabe, die sie gestartet hat, sind beendet |
| Test, Modellliste und Spracheingabe eines KI-Anbieters | Nur dieser Anbieter: sein Schlüssel, seine Adresse und seine Einstellungen | Die Antwort ist beendet |
| Geplanter Lauf, Fenster ohne Aufsicht oder Maschinenschlüssel | Die freigegebenen Maschinen und Repositories und die Grundteile. Keine Tokens der Cloud-Anbieter und keine Schlüssel der KI-Anbieter | Der Lauf ist beendet. Eine laufende Aufgabe kann nach einem Fenster weiterlaufen, wenn die Person, die das Fenster geöffnet hat, dies wählt, aber nie, nachdem die Freigabe abgelaufen ist |
| Über Remote-MCP verbundene KI | Die Maschinen und Repositories des Grants mit ihren Secrets (alle, wenn der Grant keine Grenze setzt) und die Grundteile. Keine Tokens der Cloud-Anbieter und keine Schlüssel der KI-Anbieter | Der Grant ist beendet, eine neuere Version hat ihn ersetzt, oder der Dienst hat sich schlafen gelegt. Die Teile bleiben zwischen Aufrufen geöffnet |
| Selbst gehosteter Befehlsdienst oder `rdc` ohne `--proxy` | Der gehostete Befehlsdienst wird nicht verwendet und öffnet nichts. Rediacc erhält keine lesbaren Schlüssel oder Secrets der Config | Entfällt |

- Einige Befehle öffnen mehr als die Maschine, den Datastore oder den Cluster, den sie nennen, weil sie ihn mit dem Rest der Config abgleichen:
  - Alle Repositories mit ihren Secrets: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Gelöschte Repositories, die noch aufbewahrt werden: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, und `repo undelete`, das eines davon zurückholt
  - Alle Maschinen: `cluster create`, `cluster scale`, `cluster destroy`
  - Alle Datastores: `datastore delete`, `config reconcile`, `cluster destroy`
  - Der Cloudflare-DNS-Token: `cluster create`, `cluster destroy`, `machine infra push`
- Der Dienst erhält außerdem Schlüssel, die die Richtlinie der Config und der Organisation öffnen, und einen, der prüft, welcher Schritt freigegeben wurde. Keiner davon öffnet einen anderen Teil der Config.
- Der Dienst hat keinen Schlüssel, mit dem sich eine Config speichern ließe. Er gibt jede Änderung zurück, und der Browser oder `rdc` prüft und speichert sie. Eine Änderung über Remote-MCP wartet versiegelt, bis eine Person sie im Browser freigibt.
- Ein Repository, das über den gehosteten Befehlsdienst erstellt wird, erhält seinen Schlüssel dort; der Dienst gibt ihn versiegelt zurück und speichert keine Kopie.
- Ein KI-Chat, der auf eine Freigabe wartet, hält nichts, es sei denn, ein Job, den er gestartet hat, läuft noch. Eine Hintergrundaufgabe, die wartet, hält die Config, bis sie beendet ist.
- Der Chat eines Teams öffnet die gemeinsame Config der Organisation nicht, außer dem einen KI-Anbieter, den der Chat daraus nutzt.
- Nach der Zeit in der Tabelle verwendet nichts mehr die geöffneten Teile. Der Speicher wird in diesem Moment nicht überschrieben.
- Manche Befehle schreiben, während sie sich verbinden, einen SSH-Schlüssel in eine temporäre Datei und löschen die Datei danach.
- Kein Container bedient zwei Organisationen.
- Die Freigabe eines geplanten Laufs liegt versiegelt auf dem Kontoserver, bis sie abläuft.
- Mit `--proxy` arbeitet `rdc` über den Befehlsdienst, auf den es gerichtet ist, gehostet oder selbst gehostet.

In diesem Abschnitt geht es um die Config. Die [Datenschutzerklärung](/de/privacy-policy) sagt, welche Chats, Befehlsergebnisse und Tätigkeitsberichte Rediacc verarbeitet.

## Maschinenzugriff

Personen erreichen Maschinen mit kurzlebigen Maschinen-Pässen: SSH-Zertifikaten mit etwa 8 Stunden Gültigkeit, ausgestellt unter einer Autorität, die Admins halten. Ein entferntes Mitglied verliert den Maschinenzugriff, wenn der Pass abläuft, oder sofort über die Notabschaltung.

## Im Browser

- Der Organisationsschlüssel bleibt in einem Hintergrund-Worker und lässt sich nicht exportieren.
- Seiten zeigen Secrets maskiert und machen jeweils einen Wert für 2 Minuten sichtbar.
- Eine strikte Content Security Policy erlaubt Skripte nur vom eigenen Ursprung der Web-App.

## Was kein Entwurf verhindern kann

- Entwicklerwerkzeuge im eigenen entsperrten Browser einer Person.
- Ein Skript, das in der Seite läuft, solange sie entsperrt ist.
- Eine bösartige Web-App von einem nicht vertrauenswürdigen Server.
- Browser-Erweiterungen mit Zugriff auf die Seite.

## Verwandte Themen

- [Sicherheitsmodell](/de/docs/security-model)
- [Web-Konsole](/de/docs/web-console)
- [Proxy & Executor](/de/docs/proxy-and-executor)
