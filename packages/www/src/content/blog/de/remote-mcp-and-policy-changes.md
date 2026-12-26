---
title: "Remote MCP: Ein Agent, der nur lesen kann, was seine Person lesen kann"
description: "Geben Sie einem KI-Agenten eine URL statt eines Terminals, und er handelt mit denselben Rechten wie die Person, die ihn angelegt hat: eine Config, eine Region, kurzlebige Tokens."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: de
audience: "Teams, die einen KI-Agenten ihre Server bedienen lassen wollen, ohne ihm eine Shell oder Generalzugangsdaten zu geben"
readerProblem: "Ein mit der Infrastruktur verbundener Agent erbt meist weit mehr Zugriff, als die Aufgabe braucht, und durchgesickerte Zugangsdaten eines Agenten können alles öffnen."
benefit: "Ein Agent erreicht genau eine Config, mit den Rechten der Person, die ihn angelegt hat, und nicht mehr, und der Zugriff endet von selbst."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
sourceHash: "d449abea6d55334a"
sourceCommit: "68b3981089cc7d0510c6f056c3e436bd850372b5"
translatedFrom: en
---

> **Kurzfassung.** Teams, die einen KI-Agenten auf ihren Servern arbeiten lassen wollen, haben eine einfache Sorge: Was kann der Agent sehen und ändern, sobald er verbunden ist? Mit Remote MCP bekommt der Agent eine URL, die genau eine Config erreicht, er handelt mit den Rechten der Person, die sie angelegt hat, und hält Tokens, die höchstens 1 Stunde gültig sind.
>
> - Ein Grant erreicht **eine Config** in **einer Region**.
> - Access-Tokens gelten höchstens **1 Stunde**, Refresh-Tokens höchstens **30 Tage**, und keines überlebt den Grant.
> - Eine Grant-URL gilt standardmäßig **7 Tage** und höchstens **30 Tage**.

## Das Problem

Ein KI-Agent, der Infrastruktur bedient, braucht irgendwelche Zugangsdaten. Die üblichen Optionen sind schlecht: ein Shell-Konto auf einem Server oder ein API-Token mit weit mehr Rechten, als die Aufgabe erfordert. So oder so kann der Agent lesen, was sein Betreiber nie teilen wollte, und kopierte Zugangsdaten funktionieren weiter, bis es jemandem auffällt.

Die Frage einer Sicherheitsverantwortlichen ist nicht, wie sich der Agent verbindet. Sie lautet: Was kann der Agent erreichen, sobald er verbunden ist, und was kostet ein Leck?

## Was sich ändert

Der Agent verbindet sich mit einer URL statt mit einer Maschine. MCP (Model Context Protocol, der Standardweg, über den KI-Clients Werkzeuge aufrufen) transportiert die Anfragen, und Werkzeugaufrufe laufen auf dem Executor der Organisation, nicht auf einem Laptop.

- **Der Agent wird wie seine Person behandelt.** Die Policy der Organisation, eingeschränkt durch die Policy des Teams, setzt die Obergrenze. Der Agent handelt nur dort, wo diese Obergrenze und die Freigabe durch einen Menschen es beide erlauben. Er kann keine Policy bearbeiten, keine Secret-Werte lesen und seinen eigenen Grant nicht erweitern.
- **Die Reichweite ist eine Config.** Wer drei Configs hat, legt drei Grants an. Ein Aufruf, der eine andere Config nennt, wird abgelehnt, bevor irgendetwas läuft.
- **Die Reichweite ist eine Region.** Ein Grant lebt in der Region, in der er angelegt wurde. Eine Anfrage, die in einer anderen Region ankommt, wird mit der richtigen URL beantwortet und nicht weitergeleitet.
- **Der Zugang endet planmäßig.** Tokens laufen mit dem Grant ab, ein widerrufener Grant endet beim nächsten Token-Refresh, und wer ein Refresh-Token zweimal vorlegt, widerruft damit den Grant.

Wie der Grant die Schlüssel der Config schützt, beschreibt das [Sicherheitsmodell](/de/docs/security-model).

## So sieht es aus

1. Legen Sie im Kontoportal einen Grant für eine Config an. Wählen Sie Ablaufzeit, ob nur lesend oder nicht, die erlaubten Werkzeuge sowie die Namensmuster für Maschinen und Repositories.
2. Fügen Sie die Grant-URL in den MCP-Client ein.
3. Interaktive Clients wie claude.ai melden sich per OAuth an. Agenten ohne Oberfläche nutzen das Bearer-Token des Grants.

Der lokale Server, `rdc mcp serve`, bleibt für einen Agenten verfügbar, der neben der CLI läuft. Er arbeitet mit dem Zugriff der Maschine, auf der er läuft, innerhalb derselben Policy-Obergrenze.

Läuft ein Grant ab oder wird ein Schlüssel rotiert, schlagen die Aufrufe des Agenten mit einer klaren Fehlermeldung und einem Link zur erneuten Autorisierung fehl. Ein veralteter Agent hält also an, statt halb zu funktionieren.

## Belege

Diese Grenzen setzt der Dienst durch, und sie sind in der [Referenz zu Remote MCP](/de/docs/ai-agents-mcp-remote) dokumentiert:

| Grenze | Wert |
|---|---|
| Configs pro Grant | 1 |
| Regionen pro Grant | 1 |
| Gültigkeit des Access-Tokens | 1 Stunde oder die Restlaufzeit des Grants, je nachdem, was kürzer ist |
| Gültigkeit des Refresh-Tokens | 30 Tage oder die Restlaufzeit des Grants, je nachdem, was kürzer ist |
| Gültigkeit des Grants | Standardmäßig 7 Tage, höchstens 30 Tage |
| Rate | 60 Aufrufe pro Minute, 5 gleichzeitig, pro Grant |

## Grenzen

- **Ein durchgesickerter Zugangsnachweis handelt wie seine Person.** Die URL allein öffnet nichts. Bis der Grant abläuft oder widerrufen wird, kann ein durchgesickerter Zugangsnachweis auf dieser einen Config alles tun, was sein Ersteller tun konnte. Er öffnet keine andere Config der Organisation und nichts außerhalb des Executors seiner Region.
- **Werkzeugausgaben gehen an den Modellanbieter.** Alles, was der Agent liest, geht an den KI-Anbieter, den der Nutzer verbindet. Rediacc wählt diesen Anbieter nicht aus.
- **Vor diesem Release gespeicherte Policy wird abgelehnt.** Ein Owner oder Admin muss sie neu schreiben. Schreibvorgänge an Configs über den gehosteten Executor werden vor dem Speichern gegen die Policy-Obergrenze geprüft.
- **Lokale Agenten behalten dieselbe Obergrenze.** `rdc config edit` wird jedem lokalen Agenten verweigert, und keine Umgebungsvariable gibt es frei. Ein Mensch führt es an einem Terminal aus. Einzelne Felder lassen sich weiterhin mit `rdc config field set` ändern, ein geheimes nur mit seinem aktuellen Wert.

## Nächster Schritt

Die Einrichtung dauert wenige Minuten und beginnt unter [MCP-Server einrichten](/de/docs/ai-agents-mcp).
