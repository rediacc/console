---
title: "Lizenzkette & Delegierung"
description: "Wie Rediacc die Lizenzausstellung manipulationssichtbar macht und wie delegiertes Signieren bei On-Premise-Bereitstellungen funktioniert."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: de
sourceHash: "d7b52786d30bb780"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Lizenzkette & Delegierung

Jede Lizenz, die ein Account-Server ausstellt, wird in einem Append-only-Ledger festgehalten, und jeder Eintrag ist kryptografisch mit dem vorigen verknüpft. Manipulation, Replays und das Teilen von Lizenzen werden auf der Maschine selbst erkennbar. On-Premise-Bereitstellungen erweitern das um ein Delegierungszertifikat, mit dem ein lokaler Server Lizenzen innerhalb der Grenzen eines Abonnements signieren kann.

## Wovor die Kette schützt

- **Übersprungene oder umgeordnete Einträge.** Sequenznummern steigen pro Abonnement monoton.
- **Veränderter Verlauf.** Jeder Eintrag ist an jeden vorherigen gebunden, sodass die Änderung einer vergangenen Lizenz alle folgenden ungültig macht.
- **Server-Rollback.** Der Rediacc-Agent auf jedem Server merkt sich pro Repository die höchste Sequenz, die er gesehen hat, sodass ein Server, der in der Zeit zurückgeht, abgelehnt wird.

Eine Maschine lehnt eine Lizenz ab, die eine dieser Prüfungen nicht besteht, und meldet den Grund. Die erneute Validierung der bereits installierten Lizenz wird akzeptiert, sodass Repositories jedes Mal normal starten.

## Was eine Maschine prüft

| Prüfung | Ein Fehlschlag bedeutet |
|---|---|
| Die Signatur ist gültig | Die Lizenz wurde gefälscht oder verändert |
| Die Sequenz ist nicht niedriger als die zuletzt gesehene | Der Server hat die Kette zurückgesetzt |
| Eine wiederholte Sequenz trägt denselben Ketten-Hash | Eine gegabelte Kette hat eine Nummer wiederverwendet |
| Der Ketten-Hash passt zum Lizenzinhalt | Ein Ketteneintrag wurde verändert |

Nur Operationen, die auf der vollen Stufe validieren, lesen oder verschieben den aufgezeichneten Kettenzustand. Das Starten eines Repositorys verschiebt ihn nie. Siehe [Was jede Operation braucht](/de/docs/subscription-licensing-operations).

## Wie eine Lizenz ausgestellt und erneuert wird

Die Workstation fordert eine Lizenz im angemeldeten Zustand an, und der Server signiert sie mit der nächsten Sequenznummer. Die Erneuerung läuft von der Maschine aus, die keine Kontozugangsdaten hält: Die installierte Lizenz selbst ist der Nachweis der Berechtigung. Eine Erneuerung behält die Repository-Identität und erhält neue Gültigkeitsfenster. Bei einem kostenpflichtigen Tarif scheitert sie nie daran, dass das Maschinenlimit überschritten ist, eine Neuausstellung dagegen schon. Bei einem kostenlos bereitgestellten Tarif wird eine Erneuerung über dem Limit abgelehnt, außer in den 30 Tagen nach dem Ende eines kostenpflichtigen Tarifs. Siehe [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal).

Eine Erneuerung kann mit einem dieser Codes abgelehnt werden. Eine Ablehnung lässt die installierte Lizenz unberührt.

| Code | Bedeutung |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Die Signatur oder der Ketten-Hash passt nicht zum Datensatz des Servers |
| `INVALID_LICENSE_PAYLOAD` | Die Lizenz ist fehlerhaft aufgebaut |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Das angehängte Delegierungszertifikat ist fehlgeschlagen, abgelaufen oder widerrufen worden |
| `LICENSE_IDENTITY_MISMATCH` | Die Maschine ist nicht die lizenzierte, und die 40-tägige Kulanz ist verstrichen |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED`, `TRIAL_REQUIRED` | Das Abonnement braucht Aufmerksamkeit |
| `RENEWAL_OVER_MACHINE_LIMIT` | Bei einem kostenlos bereitgestellten Tarif würde die Erneuerung das Maschinenlimit überschreiten, und die 30 Tage nach dem Ende eines kostenpflichtigen Tarifs sind vorbei |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Das Repository gehört zu einem anderen Abonnement |
| `LICENSE_RENEWAL_FAILED` | Jeder andere Fehler |

## Delegierung bei On-Premise

Ein On-Premise-Server signiert Lizenzen mit einem eigenen Schlüssel, berechtigt durch ein Delegierungszertifikat des Upstream-Account-Servers. Der Rediacc-Agent verifiziert beide Ebenen: das Zertifikat gegen Rediacc, dann die Lizenz gegen das Zertifikat. Der On-Premise-Server kann nicht außerhalb seiner Plangrenzen signieren, die im Zertifikat festgelegte Gesamtzahl der Ausstellungen nicht überschreiten und nicht über seine Gültigkeit hinaus weiter signieren. Jedes Abonnement hat ein aktives Zertifikat, und Kunden verwalten es im Portal unter **/account/delegation-certs**.

Gültigkeit, Plan-Standards, die Durchsetzung eines einzigen aktiven Zertifikats und der Portal-Workflow stehen unter [Delegierungszertifikate](/de/docs/license-chain-delegation). Offline-Erneuerung, Fork-Erkennung und Audits stehen unter [Air-Gapped-Erneuerung und Audit](/de/docs/license-chain-air-gapped).

## Verwandte Themen

- [Delegierungszertifikate](/de/docs/license-chain-delegation)
- [Air-Gapped-Erneuerung und Audit](/de/docs/license-chain-air-gapped)
- [On-Premise-Installation](/de/docs/on-premise)
- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
- [Release-Kanäle](/de/docs/release-channels)
