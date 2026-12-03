---
title: "Release-Kanäle"
description: "Wie sich Edge und Stable unterscheiden und welchen Kanal man betreiben sollte."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: de
sourceHash: "7ab1a52cd5b96acd"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc liefert CLI-Updates über zwei Kanäle aus, **Stable** und **Edge**. Beide verbinden sich mit demselben Produkt, sodass ein Konto, sein Plan und seine Limits auf beiden identisch sind. Die Kanäle unterscheiden sich nur darin, wie schnell ein Release eine Installation erreicht.

## Die Kanäle vergleichen

| | Stable | Edge |
|---|---|---|
| **Deployment-Takt** | Nach 7 Tagen Soak auf Edge | Bei jedem Merge in main |
| **Geeignet für** | Produktion und kostenpflichtige Workloads | Frühen Zugang und Evaluierung |
| **Abwägung** | Die neuesten Funktionen kommen bis zu 7 Tage später | Neuerer, weniger getesteter Code |
| **Pläne, Limits, Konto und Daten** | Gleich | Gleich |

Edge ist der Standard: Die Installationsskripte und `rdc update` nutzen ihn, sofern kein Kanal gewählt oder bereits in der Config gespeichert ist. Produktion und kostenpflichtige Workloads wählen Stable. Kritische Hotfixes können ohne Soak nach Stable ausgeliefert werden.

## Wie die Beförderung funktioniert

1. Jeder Merge in main wird sofort nach Edge ausgeliefert.
2. Nach 7 Tagen auf Edge wird das Release nach Stable befördert.
3. Ein kritischer Hotfix kann gleichzeitig in beide Kanäle gehen.

Stable hinkt Edge daher höchstens 7 Tage hinterher, und der Soak fängt Regressionen ab, bevor sie Stable erreichen.

## Ein Produkt, zwei Kanäle

Ein Konto liegt in seiner Datenregion (`eu.rediacc.cloud`, `us.rediacc.cloud` oder `asia.rediacc.cloud`), egal welcher Kanal läuft. Ein Kanalwechsel berührt nie das Konto, seine Daten oder sein Abonnement. Siehe [Datenregionen](/de/docs/data-regions).

## Kanäle wechseln

Die CLI nutzt den bei der Installation gewählten Kanal. Installationsbefehle, die Einrichtung der Paketmanager und Docker-Tags pro Kanal stehen unter [Installation](/de/docs/installation). So wechseln Sie eine installierte CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versionsrichtlinie

Der Root-Administrator einer Bereitstellung legt unter **/account/admin/version-policy** die ältesten Client-Versionen fest, die der Dienst akzeptiert, sodass sich ein Release außer Dienst stellen lässt, ohne zu warten, bis jede Installation aktualisiert hat. Jeder Client-Typ (CLI, Desktop und Web) hat eine eigene Zeile.

1. **Add policy** legt die Zeile für einen Client-Typ an, der keine hat.
2. **Edit** setzt die **Min Version**, unterhalb derer der Dienst den Client ablehnt, und die **Warn Version**, unterhalb derer der Client zum Update aufgefordert wird.
3. **Save** hält die Änderung mit der Zeit und dem Administrator fest, der sie vorgenommen hat.

## Verwandte Themen

- [Installation](/de/docs/installation)
- [Datenregionen](/de/docs/data-regions)
