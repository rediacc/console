---
title: "Einen laufenden Kubernetes-Cluster in 46 Sekunden forken"
description: "Rediacc forkt oder verschiebt jetzt einen ganzen laufenden Kubernetes-Cluster samt Daten auf eine andere Maschine oder in ein anderes Rechenzentrum, mit kurzer Umschaltzeit. Die gemessenen Zahlen stehen im Beitrag."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: de
sourceHash: "938672617cc75eef"
sourceCommit: c8a8908f7412252e302fe5280980c35d5cae82da
translatedFrom: en
---

> **Kurzfassung.** Rediacc kann jetzt einen ganzen laufenden Kubernetes-Cluster samt Daten forken oder auf eine andere Maschine oder in ein anderes Rechenzentrum verschieben. In unserem KVM-Testlabor dauerte der Fork eines Clusters mit 2 Knoten rund 46 Sekunden. Eine Migration zwischen Maschinen hatte eine Umschaltzeit von rund 16 Sekunden. Das ist keine Null-Ausfallzeit, und so nennen wir es auch nicht. Es ist eine kurze, gemessene Umschaltung. Das liefert sonst niemand.

## Die Geschichte der einen Datei, bisher

Rediacc hat von Anfang an einen Kerntrick. Das ganze System steckt in einer Datei: Apps, Datenbanken und Einstellungen zusammen. Wer die Datei kopiert, hat ein zweites System. Wer sie verschiebt, nimmt das System mit.

Bisher endete diese Geschichte an der Grenze einer Maschine. Ein Repository war ein Docker-Deployment auf einem einzelnen Host. Vertikale Portabilität, wenn man so will.

## Was neu ist

Heute gilt dasselbe Prinzip eine Ebene höher. Rediacc kann einen Cluster jetzt als Satz von Dateien halten: die Knoten-Images plus jedes persistente Volume. Damit lässt sich der gesamte laufende Cluster forken oder verschieben, genauso wie bisher ein einzelnes Repository.

Das Denkmodell bleibt gleich. Eine Kubernetes-App ist einfach ein Namespace im Cluster. Er wird wie jedes Repository geforkt. Der Cluster ist der Container, der Namespace ist das Repository.

## Das Flaggschiff: den ganzen Cluster forken oder verschieben

```bash
# Einen ganzen Cluster samt Daten seiner Repositories in einen neuen Cluster klonen
rdc cluster fork prod --to spare --tag staging

# Einen ganzen Cluster samt Daten seiner Repositories auf eine andere Maschine oder in ein anderes Rechenzentrum verschieben
rdc cluster migrate prod --to spare
```

Die ehrlichen Zahlen, durchgängig im KVM-Testlabor gemessen:

| Vorgang | Was passiert | Gemessen |
|---|---|---|
| Namespace-Fork | Namespace eines Repositorys samt PVs an Ort und Stelle klonen | ~1 bis 5 s |
| Fork eines einzelnen RBD-Images | Copy-on-Write-Klon eines Ceph-basierten PV | ~5 s |
| Fork eines ganzen Clusters mit 2 Knoten | Drain, Reflink von Control Plane und Agent, Identität auf neue IPs umschreiben, Original unberührt | ~46 s |
| Cluster-Migration zwischen Maschinen | Heißes Vorab-Kopieren plus Stopp-und-Neustart-Umschaltung | ~16 s Umschaltzeit |

Ein Fork lässt das Original laufen und unberührt. Eine Migration kopiert vorab, während der Cluster weiter Anfragen bedient, stoppt dann, sendet das letzte Delta und startet am Ziel neu. Die Umschaltzeit sind diese 16 Sekunden.

## Warum das sonst niemand liefert

Wir haben geprüft, bevor wir die Aussage getroffen haben.

- Velero und Kasten K10 sichern einen Cluster und stellen ihn an anderer Stelle wieder her. Das ist Stoppen und Wiederherstellen. Gute Werkzeuge, andere Aufgabe.
- `clusterctl move` von Cluster API verlagert die Definition des Clusters. Die Form zieht um, die Daten nicht.
- Ceph-RBD-Mirroring repliziert Volumes asynchron in einen zweiten Cluster. Das ist Disaster Recovery für die Daten, kein Umzug des Clusters.

Keines davon forkt einen laufenden Cluster samt Daten. Diese Lücke schließt das Release.

## Das eigene Kubernetes behalten

Das ist kein neues Kubernetes. Rediacc betreibt k3s für dich oder verbindet sich mit einem vorhandenen Cluster über die eigene kubeconfig. Volumes laufen über ceph-csi RBD. Die Manifeste bleiben unverändert in deiner Hand.

Die Bereitstellung ist anbieterunabhängig. Sie läuft auf eigenen KVM-Hosts oder bei Clouds wie Linode mit privaten VLANs. Node-Pools trennen die festplattenlastigen Ceph-Knoten von den CPU-lastigen Kubernetes-Knoten, sodass jede Seite nach ihren eigenen Regeln skaliert.

## Die Einschränkungen, offen benannt

Drei Dinge sollen klar festgehalten sein.

Beim Umschalten einer Migration starten die Workloads am Ziel neu. Das ist keine Live-Migration, und sie wird auch nicht als solche verkauft.

Die Standardkonsistenz ist Crash-Konsistenz: dieselbe Semantik wie bei einem Stromausfall. Anwendungskonsistente Kopien sind möglich, wenn die Dateisysteme der Workloads während des Kopierens eingefroren werden.

Die Zahlen oben stammen aus dem KVM-Testlabor mit einem Cluster aus 2 Knoten. Eigene Hardware und Clustergröße verändern sie. Das Gesamtbild bleibt gültig, weil die Kopien Copy-on-Write sind, aber vor jedem Versprechen an das eigene Team lohnt sich eine Messung auf der eigenen Hardware.

## Ausprobieren

Die vollständige Anleitung samt Objektmodell und Speicherlayout steht in der [Kubernetes-Dokumentation](/de/docs/kubernetes). Wer Rediacc bereits nutzt, aktualisiert die CLI und beginnt mit einem Namespace-Fork. Der dauert ein paar Sekunden und folgt demselben Prinzip auf jeder Ebene.
