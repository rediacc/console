---
title: "Lizenzerneuerung auf Maschinen"
description: "Wie Maschinen ihre Lizenzen für Backups ohne Aufsicht selbst erneuern und wie man ein blockiertes Backup liest."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: de
sourceHash: "eae778938efb6be3"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Lizenzerneuerung auf Maschinen

Geplante Backups laufen ohne Aufsicht und brauchen eine Lizenz, die nicht abgelaufen ist. Die Lizenz eines Forks gilt höchstens 7 Tage, und Maschinen halten keine Kontozugangsdaten. Die Selbsterneuerung schließt diese Lücke: Eine Maschine erneuert sich aus ihrer eigenen installierten Lizenz, ohne Token und ohne Anmeldung.

## Wie die Erneuerung funktioniert

Jede Lizenz hält die Adresse des Account-Servers fest, der sie signiert hat. Die Maschine legt diesem Server ihre installierte Lizenz vor, der seine eigene Signatur verifiziert und eine frische Lizenz mit neuer Gültigkeit zurückgibt. Die Maschine installiert sie und validiert sie erneut. Eine Maschine, die zwei Account-Server bedient, erneuert gegenüber jedem. Die Erneuerung bindet die Lizenz nach einer VM-Migration auch wieder an die Maschine.

Jedes geplante Backup versucht zuerst eine Erneuerung. Der Versuch erfolgt nach bestem Bemühen, sodass eine Ablehnung, ein Netzwerkproblem oder ein älterer Rediacc-Agent das Backup selbst nie verhindert. Lizenzen lassen sich auch von Hand von der Workstation aus aktualisieren:

```bash
rdc plan refresh -m <machine>
```

Wenn Sie angemeldet sind, holt der Befehl die Lizenzen der Maschine erneut vom Konto. Ohne Anmeldung erneuert die Maschine ihre eigenen fälligen Lizenzen, wie vor einem Backup.

Ein abgelaufenes Repository blockiert die anderen auf derselben Maschine nicht.

## Warum eine Erneuerung abgelehnt wird

| Ursache | Lösung |
|---|---|
| Das Abonnement ist ausgelaufen, ausgesetzt oder über die Kulanzfrist hinaus | Abrechnung. Die Erneuerung läuft weiter, sobald das Abonnement aktiv ist |
| Das Delegierungszertifikat ist abgelaufen oder widerrufen | Das Zertifikat auf dem On-Premise-Server erneuern |
| Die Maschine passt nicht mehr, und die 40-tägige Kulanz ist verstrichen | Von der aktuellen Maschine neu ausstellen |

Eine Erneuerung wird nie wegen der Zahl der Maschinen abgelehnt, auch nicht, weil eine Maschine entfernt wurde.

Eine abgelehnte Erneuerung lässt die installierte Lizenz unberührt, und die Maschine läuft damit weiter, bis sie hart abläuft.

## Ein blockiertes Backup lesen

Lehnt die Lizenzierung ein Backup ab, hält die Maschine das fest. Prüfen Sie es mit:

```bash
rdc machine status <machine> --licenses
```

Die Spalte `backups` zeigt `BLOCKED` mit dem Grund, und derselbe Text wird unter der Tabelle als Fehler ausgegeben. Die Spalte `renewed` zeigt das Ergebnis der letzten Erneuerung ohne Aufsicht, einschließlich des Ablehnungscodes des Servers, der ein Abrechnungsproblem von einem Zertifikatsproblem unterscheidet. Eine erfolgreiche Erneuerung oder ein Backup, das seine Prüfung besteht, löscht die Markierung. Es muss nichts quittiert werden.

## Verwandte Themen

- [Was jede Operation braucht](/de/docs/subscription-licensing-operations)
- [Maschinen und Cluster](/de/docs/subscription-licensing-slots)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
