---
title: "Einen laufenden Kubernetes-Cluster samt Daten forken"
description: "Kopieren Sie einen ganzen laufenden Kubernetes-Cluster samt Daten für eine Generalprobe, oder verschieben Sie ihn mit kurzer Umschaltzeit auf eine andere Maschine. Die gemessenen Zahlen stehen im Beitrag."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: de
audience: "Plattform-Teams, die zustandsbehaftete Anwendungen auf Kubernetes betreiben und realistische Testkopien oder einen Weg zum Umziehen von Clustern brauchen"
readerProblem: "Wer ein Upgrade testen oder einen Cluster umziehen will, muss ihn aus Backups neu aufbauen. Das dauert Stunden, und die Live-Daten fehlen trotzdem."
benefit: "Eine vollständige Kopie des laufenden Clusters samt Daten in rund 85 Sekunden auf einem Knoten, während das Original weiter bedient."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "c2625d2748bf8021"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> Aktualisiert am 2026-12-13: Zahlen auf der aktuellen Architektur neu gemessen.

> **Kurzfassung.** Plattform-Teams, die zustandsbehaftete Anwendungen auf Kubernetes betreiben, bekommen selten eine realistische Kopie der Produktion zum Testen, und ein Cluster-Umzug bedeutet meist einen langen Stopp mit anschließender Wiederherstellung. Rediacc forkt einen ganzen laufenden Cluster samt Daten in rund 85 Sekunden auf einem einzelnen Knoten, und in unserem Testlabor beantwortete das Original währenddessen 4941 von 4943 Health-Checks (99,96 %).

## Das Problem

Ein Kubernetes-Upgrade, eine Speicheränderung oder ein riskantes Deployment verdient eine Generalprobe am echten System. In der Praxis läuft die Probe auf einem Staging-Cluster, der längst auseinandergedriftet ist: andere Daten, andere Volumes, die Konfiguration vom letzten Quartal. Eine originalgetreue Kopie aus Backups aufzubauen dauert Stunden, und wenn sie steht, ist sie schon veraltet.

Einen Cluster auf eine andere Maschine zu verschieben, sieht genauso aus. Der übliche Weg: Backup ziehen, stoppen, anderswo wiederherstellen und hoffen, dass nichts zurückgeblieben ist.

## Was sich ändert

- **Eine Generalprobe am echten Cluster.** Ein Befehl erzeugt einen separaten Cluster mit denselben Apps, Einstellungen und Volume-Daten, und das Original läuft weiter.
- **Ein Umzug mit kurzer, gemessener Umschaltzeit.** Workloads halten kurz an und starten samt ihren Daten auf dem Ziel neu.
- **Dasselbe Modell wie bei einer einzelnen App.** Eine Kubernetes-App ist ein Namespace im Cluster und lässt sich wie jedes Repository forken. Der Cluster enthält die Namespaces; jeder Namespace ist ein Repository.

In einem Satz: Rediacc behandelt die Knotenfestplatten des Clusters und jedes persistente Volume als eine Einheit, die es kopieren oder verschieben kann. Die [Kubernetes-Dokumentation](/de/docs/kubernetes) beschreibt das Modell.

## So sieht es aus

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine on the same Ceph storage
rdc cluster migrate prod --to server-2
```

Das ist kein neues Kubernetes. Rediacc betreibt k3s für das Team oder verbindet sich über die eigene kubeconfig mit einem bestehenden Cluster, und die Manifeste bleiben unverändert. Es läuft auf den eigenen KVM-Hosts des Teams oder in Clouds wie Linode mit privaten VLANs, und Node-Pools halten speicherlastige und rechenlastige Knoten getrennt, sodass jede Seite für sich skaliert.

## Belege

Ende zu Ende gemessen in unserem KVM-Testlabor:

| Vorgang | Ergebnis | Gemessen |
|---|---|---|
| Fork des ganzen Clusters, ein Knoten | Ein separater Cluster mit eigener Identität; das Original bedient weiter | ~85 s |
| Fork des ganzen Clusters, mehrere Knoten | Dasselbe, über mehrere Knoten | 125 bis 161 s |
| Health-Checks am Original während des Forks | Beantwortet | 4941 von 4943 (99,96 %) |
| Cluster-Umzug auf eine andere Maschine mit demselben Ceph-Speicher | Ausfallzeit, wie der Orchestrator sie zählt | 21,6 s |
| Derselbe Umzug, von Anfang bis Ende gezählt | Inklusive Freigabe der Volumes auf der Quelle | 53 bis 56 s |

Planen sollten Sie mit der längeren Umzugszeit.

Backup-Werkzeuge wie Velero und Kasten K10 sichern einen Cluster und stellen ihn in einem anderen wieder her. `clusterctl move` von Cluster API verlegt die Definition des Clusters, nicht seine Daten. Ceph-RBD-Mirroring kopiert Volumes für die Notfallwiederherstellung in einen zweiten Cluster, verschiebt aber nicht den Cluster. Ein Cluster-Fork lässt das Original weiterlaufen und nimmt dessen Daten mit.

## Grenzen

- **Ein Umzug hat Ausfallzeit.** Workloads starten während der Umschaltung auf dem Ziel neu. Das ist keine Live-Migration, und die Ausfallzeit oben ist real.
- **Kopien sind absturzkonsistent.** Ein Fork oder Umzug hält denselben Zustand fest wie nach einem Stromausfall. Datenbanken erholen sich so, wie sie es nach einem Stromausfall tun; eine App, die ein sauberes Herunterfahren braucht, sollte also vorher gestoppt werden oder ihre Schreibvorgänge abschließen.
- **Laborzahlen sind Laborzahlen.** Andere Hardware und Clustergrößen verändern sie. Messen Sie auf Ihrer eigenen Hardware, bevor Sie jemandem ein Zeitfenster zusagen.
- **Ein Umzug bleibt auf einem Ceph-Speicher.** Die 21,6 s gelten für einen Umzug zwischen Maschinen, die ihn sich teilen. Das Verschieben in einen Cluster auf einem anderen Ceph-Speicher ist experimentell.

## Nächster Schritt

Die vollständige Anleitung steht in der [Kubernetes-Dokumentation](/de/docs/kubernetes). Teams, die Rediacc bereits nutzen, können die CLI aktualisieren und mit einem Namespace-Fork beginnen.
