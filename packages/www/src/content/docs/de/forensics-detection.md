---
title: "Forensik: Erkennung"
description: "Wie die Forensik abnormalen Datenverkehr markiert, ein Repository auf vollständige Erfassung umschaltet und Owner und Admins alarmiert."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: de
sourceHash: "1863590d94209bbb"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Forensik: Erkennung

Die Erfassung allein zeigt erst, was geschehen ist, wenn jemand hinsieht. Die Erkennung betrachtet die Datensätze, sobald sie eintreffen, sodass ein Repository, das Daten nach außen zu schieben beginnt, noch während des Vorgangs markiert wird. Jedes Repository wird mit seinem eigenen Verlauf verglichen, nie mit einer festen Schwelle für alle. Auf den von Rediacc gehosteten Konten ist die Erkennung geplant und noch nicht verfügbar.

## Der Spike-Trigger

Auf jeder Erfassungsstufe beobachtet ein Trigger die ausgehenden Bytes pro Minute. Steigt eine Minute über das Zehnfache des gleitenden Durchschnitts des Repositorys und über 50 MiB, schaltet das Repository für 24 Stunden auf die Erfassung `full` um. Der Trigger braucht zuvor 24 Stunden Beobachtung. Eine auslösende Minute fließt nicht in den Durchschnitt ein, sodass ein Datenabfluss nicht die Basislinie anheben kann, die den nächsten erkennen soll.

Der Trigger läuft auf der Maschine und reagiert daher sofort, auch offline.

## Erkennung auf dem Server

Der Account-Server führt auf eingehenden Datensätzen eigene Detektoren aus, sodass die Erkennung eine kompromittierte Maschine überlebt. Kein Sprachmodell liest einzelne Datensätze.

| Detektor | Sucht nach |
|---|---|
| Basislinien nach Wochenstunde | Bytes, Verbindungen, Zielen, DNS-Namen und Prozessen außerhalb des üblichen Rhythmus des Repositorys für diese Stunde |
| Flow-Neuheit | Einem Flow, der den bisher gesehenen Flows nicht gleicht |
| Batch-Ausreißer | Einem Batch von Flows, der als Ausreißer bewertet wird, mit den Merkmalen, die die Bewertung bestimmten |
| Erstmals gesehen | Einem Prozess, der eine sensible Datei öffnet, die er noch nie geöffnet hat |

Jeder Fund listet die Gründe auf, die ihn ergeben haben, und seine Erklärung wird aus diesen Gründen aufgebaut.

## Alarme

Ein Fund wird zu einer Portal-Benachrichtigung und einer E-Mail an Owner, Admins und den Sicherheitskontakt. Ein Fund auf einer Offline-Maschine schaltet das Repository dieser Maschine auf `full` um und wird zugestellt, sobald die Verbindung zurückkehrt, mit seinem ursprünglichen Erkennungszeitpunkt.

## Detektor-Updates

Detektorparameter werden als signierte Bundles ausgeliefert, und ein unsigniertes oder älteres Bundle wird abgelehnt. Air-Gapped-Installationen erhalten dasselbe signierte Bundle mit `rdc server bundle`, es sei denn, `--no-models` wird übergeben.

## Nächste Schritte

1. Öffnen Sie eine Untersuchung zum Repository, um die markierten Flows in der Zeitleiste zu sehen.
2. Erklären Sie einen Vorfall, um die Beweise einzufrieren ([Reaktion auf Vorfälle](/de/docs/incident-response)).

## Verwandte Themen

- [Forensik](/de/docs/forensics)
- [Reaktion auf Vorfälle](/de/docs/incident-response)
