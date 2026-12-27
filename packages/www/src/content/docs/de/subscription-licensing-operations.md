---
title: "Was jede Operation braucht"
description: "Welche Repository-Operationen eine gültige Lizenz brauchen, was nach dem Ende eines Abonnements weiterläuft und wie sich Lizenzfehler beheben lassen."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: de
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Was jede Operation braucht

Eine Repository-Lizenz bindet ein Repository an eine Maschine und ein Abonnement. Operationen werden auf einer von vier Stufen geprüft, und die Stufe entscheidet, was eine abgelaufene Lizenz oder ein ausgelaufenes Abonnement stoppt.

| Stufe | Operationen | Ablauf geprüft |
|---|---|---|
| Provisioning | `repo create`, `repo fork`, `repo commit` | Ja, und zuerst wird eine Lizenz ausgestellt |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, geplante Backups | Ja |
| Operate | `repo up`, `repo up --all`, `repo exec`, Autostart bei einem Neustart | Nein |
| None | `repo down`, `repo delete`, Auflisten und schreibgeschützte Befehle | Keine Lizenz nötig |

Signaturen, Maschinenbindung und Repository-Bindung werden auf jeder Stufe durchgesetzt. Nur die Zeitfenster werden für Operate gelockert, sodass eine abgelaufene Lizenz nie verhindern kann, dass ein Repository läuft oder herunterfährt.

Eine Maschine über dem Limit des Tarifs nimmt keine neue Arbeit an; was läuft, läuft weiter. Siehe [Maschinen und Cluster](/de/docs/subscription-licensing-slots).

## Nach dem Ende eines Abonnements

Laufende Repositories funktionieren weiter. Für alles andere gelten zwei Regeln:

- **Operationen, die den Account-Server brauchen**, stoppen sofort, weil der Server das Signieren ablehnt: `create`, `fork` und jede Aktualisierung oder Erneuerung.
- **Operationen, die nur eine gültige installierte Lizenz brauchen**, laufen weiter, bis sie hart abläuft: `resize`, `expand` und die Backup-Übertragung. Die Lizenz eines Repositorys läuft 60 Tage nach dem Enddatum des Abonnements hart ab. Die Lizenz eines Forks gilt höchstens 7 Tage, sodass Maschinen mit vielen Forks auf die [Selbsterneuerung](/de/docs/subscription-licensing-renewal) angewiesen sind.

Ein ausgelaufenes Abonnement stoppt daher das Wachstum der Flotte sofort und das Wachstum bestehender Repositories nach 60 Tagen.

## Offline-Maschinen

Die Validierung geschieht auf der Maschine, sodass laufende Befehle keine Verbindung zum Account-Server brauchen. Die Signaturprüfung lässt sich nicht abschalten. Eine abgelaufene Lizenz muss vor `resize` oder `expand` ersetzt werden, entweder von der Workstation oder indem die Maschine sich selbst erneuert.

## Eine VM verschieben

Eine Maschinen-ID leitet sich aus Hardware-Kennungen ab und ändert sich, wenn ein Anbieter eine VM migriert. Eine Lizenz wird 40 Tage ab dem Tag ihrer Ausstellung akzeptiert, auch wenn die Maschinen-ID nicht mehr passt. Eine Aktualisierung innerhalb dieser Zeit bindet sie an die neue ID. Bei einem kostenlos bereitgestellten Tarif einer Organisation, die nie bezahlt hat, beträgt diese Frist 72 Stunden. Innerhalb dieser Zeit laufen Repositories ohne manuellen Schritt weiter, und nach der Aktualisierung zählt die verschobene Maschine für die [Zahl der Maschinen](/de/docs/subscription-licensing-slots) als dieselbe Maschine. Prüfen Sie es mit `rdc machine status <machine> --system --licenses`.

## Wiederherstellung nach Fehlern

| Ergebnis | Verhalten |
|---|---|
| `missing` | `rdc` autorisiert bei Bedarf, aktualisiert die Lizenzen und versucht es einmal erneut. Normal bei der ersten Nutzung in einem frisch geforkten Datastore |
| `expired` | `rdc` aktualisiert die Lizenzen und versucht es einmal erneut |
| `machine_mismatch` | Schlägt fehl, von der aktuellen Maschine neu ausstellen |
| `repository_mismatch` | Schlägt fehl, Lizenzen ausdrücklich mit `rdc plan refresh` aktualisieren |
| `identity_mismatch` | Schlägt fehl, das Repository passt nicht zur installierten Lizenz, zum Beispiel eine aus einem anderen Datastore kopierte Datei |
| `invalid_signature`, `sequence_regression` | Schlägt als Integritätsproblem fehl |
| `cert_expired` | Jede Operation der Stufen Provisioning und Full schlägt fehl, während `repo up` und Autostart weiterlaufen. Das Delegierungszertifikat erneuern |
| `cert_invalid` | Schlägt fehl, das Zertifikat nach Behebung des verletzten Limits neu ausstellen |

Fehlschlagende Fälle verbrauchen keine Aufrufe zur Aktualisierung oder Ausstellung beim Konto.

## Verwandte Themen

- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [Repositories](/de/docs/repositories)
