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
sourceHash: "af1132aef1930d98"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Sicherheitsmodell: Konsole, Maschinen und Browser

Diese Seite behandelt, was einen aus der Web-Konsole ausgeführten Befehl schützt, wie Personen Maschinen erreichen und was der Browser absichert. Das umfassendere Modell steht im [Sicherheitsmodell](/de/docs/security-model).

## Der Befehlsdienst

Der Befehlsdienst führt Befehle für die [Web-Konsole](/de/docs/web-console) aus ([Proxy & Executor](/de/docs/proxy-and-executor)).

- Der Browser verifiziert den signierten Schlüssel des Dienstes, der in der Web-App und der CLI festgelegt ist, bevor er etwas dafür versiegelt.
- Was der Browser versiegelt, ist an die Sitzung, die Organisation und das Ziel gebunden.
- Sitzungen enden nach 30 Minuten Leerlauf und spätestens nach 8 Stunden.
- Jeder Befehl und seine Ausgabe sind Ende-zu-Ende versiegelt. Der Dienst erhält nur, was jeder Befehl braucht, und Arbeit ohne Aufsicht erhält nur die Maschinen und Repositories, die dafür freigegeben sind.
- Eine Maschine ohne festgehaltene Host-Identität wird abgelehnt, bis ein Admin sie einmal festhält: scannen, dann bestätigen.

Der gehostete Dienst sieht nur, was ein Befehl braucht, und nur für Minuten. Ein selbst gehosteter Dienst und die CLI laufen auf den eigenen Hosts der Organisation, sodass kein Rediacc-System das Secret sieht.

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
