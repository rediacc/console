---
title: "On-Premise-Lizenzierung"
description: "Wie ein On-Premise-Server mit einem Delegierungszertifikat lizenziert wird und wie man es anwendet, erneuert und Fehler behebt."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: de
sourceHash: "1b2e28f4417b433d"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# On-Premise-Lizenzierung

Ein On-Premise-Server stellt Lizenzen lokal unter einem Delegierungszertifikat aus, das upstream signiert wird. Das Zertifikat berechtigt den eigenen Signaturschlüssel des Servers und hält ihn innerhalb der Plangrenzen des Abonnements. Das kryptografische Design steht unter [Lizenzkette & Delegierung](/de/docs/license-chain). Diese Seite behandelt den Betrieb.

## Ein Abonnement, eine Installation

Ein Abonnement hält höchstens ein aktives Delegierungszertifikat. Jede Installation setzt ihre Limits gegen ihr eigenes lokales Ledger durch, sodass ein zweites Zertifikat das Kontingent vervielfachen würde, ohne dass es sich abgleichen ließe. Getrennte Umgebungen wie Staging, Disaster Recovery oder eine andere Region brauchen je ein Abonnement. Das Erstellen eines zweiten aktiven Zertifikats wird abgelehnt, wobei das vorhandene Zertifikat genannt wird und die Wahl besteht, es zu erneuern (was die Kette bewahrt) oder zu widerrufen und neu anzulegen (was sie zurücksetzt).

## Wie das Zertifikat ankommt

Die Installation erzeugt die Signaturschlüssel auf der Maschine, und das angemeldete Konto stellt ein Zertifikat für genau diesen Schlüssel aus. Die Installation braucht eine Anmeldung, die Delegierungszertifikate ausstellen darf. Bei einer älteren Anmeldung oder einem Mitglied ohne diesen Scope wird dazu aufgefordert, `rdc auth login` erneut als Owner oder Admin mit 2FA auszuführen. Zertifikate lassen sich auch im Portal unter **Zertifikate** erstellen. Für Maschinen ohne Weg zum Account-Server siehe [On-Premise offline und CLI](/de/docs/on-premise-offline).

## Ein Zertifikat ersetzen oder erneuern

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Der Befehl übergibt das Zertifikat an den laufenden Server, der es verifiziert und antwortet. Ein Server mit ausgehendem HTTPS zum Account-Server erneuert automatisch, wenn der Ablauf naht, mit einem Token nur für die Erneuerung, das bei der Installation erstellt wurde. Eine fehlgeschlagene Erneuerung behält das aktuelle Zertifikat bis zu seinem Ablauf und versucht es später erneut.

## Wenn ein Zertifikat abgelehnt wird

Der Server lehnt beim Start ein Zertifikat ab, das fehlerhaft ist, für einen anderen Schlüssel ausgestellt wurde oder nicht von Rediacc signiert ist. Er legt es dann beiseite, läuft weiter und signiert keine Lizenzen: Eine Anfrage danach wird mit 503 `DELEGATION_CERT_REFUSED` beantwortet, und `rdc server status` zeigt `cert REFUSED (reason)`. Der Status zeigt auch den kostenlosen Tarif, doch in diesem Zustand kann der Server nur Anfragen nach kostenlosen Lizenzen an Rediacc weitergeben, und dafür braucht er eine Internetverbindung. Führen Sie `rdc server cert apply` mit einem gültigen Zertifikat aus, um es zu reparieren.

Ein abgelaufenes Zertifikat bleibt geladen, aber der Server signiert damit keine Lizenzen. Eine Lizenzanfrage wird mit 503 `DELEGATION_CERT_EXPIRED` beantwortet. Die Maschinen lehnen auch die früher unter demselben Zertifikat ausgestellten Lizenzen ab. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` und geplante Backups stehen still, bis ein gültiges Zertifikat angewendet ist und die Lizenzen erneuert sind. `repo up`, `repo exec`, `repo down` und der Autostart nach einem Neustart funktionieren weiter, und laufende Dienste laufen weiter.

| Grund | Ursache |
|---|---|
| `malformed` | Die Datei ist kein gültiges Zertifikat |
| `bad-signature` | Nicht mit dem konfigurierten Upstream-Schlüssel signiert |
| `wrong-key` | Für einen anderen Schlüssel als den dieses Servers ausgestellt |
| `expired` | Die Gültigkeit ist bereits abgelaufen |
| `not-newer` | Nicht neuer als das geltende Zertifikat |
| `other-subscription` | Gehört zu einem anderen Abonnement |
| `chain-ahead`, `chain-fork` | Passt nicht zum lokalen Ausstellungs-Ledger des Servers |
| `no-upstream-key` | Der Server hat keinen Upstream-Schlüssel zur Verifizierung |

## Sicherheitseigenschaften

Das Delegierungsmodell schützt vor gefälschten Lizenzen (der Server signiert nur innerhalb der Plangrenzen), dem Teilen von Zertifikaten über Bereitstellungen hinweg (ein erneuertes Zertifikat passt nur zur Kette des Servers, der es angefordert hat), der Umgehung des Kontingents mit mehreren Installationen (ein Zertifikat pro Abonnement) und dem Zurücksetzen der Kette. Das Erneuerungs-Token gewährt nur die Erneuerung.

Es schützt nicht vor einem geleakten privaten On-Premise-Schlüssel, der bis zum Ablauf des Zertifikats Lizenzen signieren kann. Widerrufen Sie das Zertifikat, stellen Sie ein neues für einen neuen Schlüssel aus und behandeln Sie vom alten Schlüssel signierte Lizenzen als verdächtig. Der Upstream-Master-Schlüssel ist der Vertrauensanker.

## Verwandte Themen

- [On-Premise-Installation](/de/docs/on-premise)
- [On-Premise offline und CLI](/de/docs/on-premise-offline)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
