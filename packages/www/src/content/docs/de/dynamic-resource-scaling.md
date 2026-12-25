---
title: Dynamische Ressourcenskalierung
description: Erstellen Sie eine Cloud-Architektur mit grenzenloser Flexibilität für KI-Training und dynamische Workloads.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: de
sourceHash: "ba3896538af7b133"
sourceCommit: "d827daeabdb59af00e59890ab4f49b5136912f6d"
---

> **Ist Ihre Cloud-Architektur starr? Bauen Sie mit grenzenloser Flexibilität.**

**Hinweis:** Dies ist ein **Anwendungsbeispiel**, das zeigt, wie Rediacc dieses Problem lösen kann. Rediacc ist ein Startup, und diese Szenarien sind mögliche Anwendungen, keine abgeschlossenen Fallstudien.

**Krisenszenario:** Die KI-Trainingszeiten wurden **zwei- bis dreimal verlängert**, was zu Projektverzögerungen führte. Während sie auf Ressourcen warteten, erlitten die Ingenieure erhebliche Produktivitätsverluste, was den Wettbewerbsvorteil des Unternehmens gefährdete.

## Das Problem

Die Softwareentwickler des Unternehmens haben Leistungsprobleme mit Servern vor Ort, die für das **Training von KI-Modellen** verwendet werden: 
* Während der **Bürozeiten** (08:00–17:00 Uhr) erreichen Serveranfragen eine Kapazität von 99 % 
* Training, das eine hohe Rechenleistung erfordert, führt dazu, dass die Hardware **nicht ausreicht**

**Nach Lösung suchen:** 
* Die Kosten für ein Server-Upgrade gelten aufgrund der **täglichen Nutzung von 6–7 Stunden** als nicht angemessen. 
* Obwohl eine Cloud-Migration in Betracht gezogen wird, stellen **Datenübertragungskosten** und **Synchronisierungsschwierigkeiten** Hindernisse dar

## Krisenauswirkungen

* KI-Schulungszeiten **verlängern sich um das 2-3-fache**, Projekte verzögern sich 
* Ingenieure erleiden **Produktivitätsverluste**, während sie auf Ressourcen warten 
* Das Unternehmen steht vor dem Risiko, **sukzessive seinen Wettbewerbsvorteil einzubüßen**

## Rediacc-Lösung

Systemingenieur Yüksel entwickelt **ein Hybridmodell** mit Rediacc:

![Hybrid Cloud Scaling](/img/hybrid-cloud-scaling.svg)

### 1. **Sofortige Cloud-Migration** 
* Während der Bürozeiten werden On-Premise-Dienste **mit allen Daten und Konfigurationen** in die Cloud geklont. 

### 2. **Dynamische Skalierung** 
* Server in der Cloud-Umgebung werden **so viel gemietet, wie für das KI-Training benötigt wird** 
* Die Rechenleistung wächst mit der Zahl der gemieteten Server

### 3. **Nachtsynchronisation** 
* Am Ende des Arbeitstages **holt das Team die Cloud-Kopie zurück** in die lokale Umgebung
* Nachts arbeitende Ingenieure können ihren Betrieb mit **aktuellen Daten** fortsetzen

## Ergebnis

**Kostenvorteil:** 
* Cloud-Server werden **stundenweise** gemietet, nur solange sie gebraucht werden
* Die Notwendigkeit, lokale Server zu aktualisieren, wurde **eliminiert**

**Leistungssteigerung:** 
* Das Training läuft auf gemieteten Servern und wartet nicht mehr auf die eigenen
* Entwickler warten während der Bürozeiten nicht mehr auf einen freien Server

**Flexibles Arbeiten:** 
* Die zurückgeholte Kopie ersetzt die lokale, deshalb wird **immer nur auf einer Seite** gearbeitet
* Die Nachtschicht arbeitet mit **dem Stand der letzten Übertragung**
