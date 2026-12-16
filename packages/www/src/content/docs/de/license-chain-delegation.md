---
title: "Delegierungszertifikate"
description: "Gültigkeitsregeln, die Begrenzung auf ein aktives Zertifikat und der Portal-Workflow für Delegierungszertifikate bei On-Premise-Installationen."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: de
sourceHash: "f2f11e2edbd36f4c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Delegierungszertifikate

Ein Delegierungszertifikat berechtigt eine On-Premise-Installation, Lizenzen mit einem eigenen Schlüssel zu signieren, innerhalb der Grenzen des Abonnements. Organisationen, deren Maschinen den Rediacc-Account-Server erreichen, brauchen keines. Die Portalseite unter **/account/delegation-certs** ist für jeden Kunden sichtbar, und nur die Gültigkeitsgrenzen unterscheiden sich je nach Plan.

## Was ein Zertifikat enthält

Das Zertifikat nennt das Abonnement und enthält dessen Plangrenzen fest: Maschinen, Repository-Größe und monatliche Ausstellungen. Es setzt außerdem eine Obergrenze für die Gesamtzahl der Ausstellungen, den öffentlichen Schlüssel des On-Premise-Servers, den Startpunkt der Kette und das Gültigkeitsfenster. Rediacc signiert es, sodass es sich nicht bearbeiten lässt.

## Gültigkeit

| Plan | Standardgültigkeit | Obergrenze |
|---|---|---|
| Kostenlos | 15 Tage | 30 Tage |
| Professional | 60 Tage | 120 Tage |
| Business | 90 Tage | 180 Tage |
| Enterprise | 120 Tage | 365 Tage |

Der Standard gilt, wenn keine Länge angefordert wird, und die Obergrenze ist die längste anforderbare Dauer. Der Support kann für ein Abonnement einen eigenen Wert festlegen, der Standard und Obergrenze ersetzt, im Bereich von 1 bis 365 Tagen. Jedes Zertifikat ist außerdem auf das Ablaufdatum des Abonnements plus 3 Tage Kulanz begrenzt, sodass monatliche Abonnements Zertifikate erhalten, die am Abrechnungszyklus ausgerichtet sind.

Der Dialog zum Erstellen zeigt die tatsächliche Länge vorab an und nennt den Grund, falls sie verkürzt wurde: die Obergrenze des Plans, eine Überschreibung des Abonnements oder das Ende des Abonnements.

Installationen mit automatischer Erneuerung erneuern, wenn noch etwa ein Drittel der Gültigkeit übrig ist, nie später als der konfigurierte Schwellenwert.

## Ein aktives Zertifikat

Ein Abonnement hat höchstens ein aktives Zertifikat. Jede Installation setzt ihre Kontingente gegen ihr eigenes lokales Ledger durch, sodass mehrere Zertifikate das Kontingent vervielfachen würden, ohne dass es sich abgleichen ließe. Umgebungen wie Produktion, Staging und Disaster Recovery brauchen je ein Abonnement.

Das Erstellen eines zweiten Zertifikats zeigt einen Dialog mit zwei Möglichkeiten:

- **Renew (empfohlen).** Verlängert die vorhandene Kette. Bereits ausgestellte Lizenzen funktionieren weiter.
- **Revoke and Create New.** Beginnt eine neue Kette. Unter dem alten Zertifikat ausgestellte Lizenzen werden nicht mehr verifiziert, sobald seine Gültigkeit endet. Nur nutzen, nachdem auf eine neue Installation mit anderem Schlüssel umgestellt wurde oder nach einem kompromittierten Schlüssel.

Das Erstellen ist auf 10 Versuche pro gleitenden 24 Stunden und Abonnement begrenzt, fehlgeschlagene Versuche eingeschlossen. Das Portal zeigt, wann ein neuer Versuch möglich ist.

## Wer was darf

| Aktion | Owner | Admin | Member |
|---|---|---|---|
| Auflisten, ansehen, herunterladen | Ja | Ja | Ja |
| Erstellen, widerrufen, Auto-Renew-Token erzeugen, eine Air-Gapped-Erneuerung verarbeiten | Ja | Ja | Nein |

## Automatische Erneuerung aktivieren

1. Öffnen Sie **/account/delegation-certs** und wählen Sie **Get auto-renew token**.
2. Kopieren Sie die Werte `UPSTREAM_URL` und `UPSTREAM_API_KEY` in die `.env` der On-Premise-Installation.

Das Token dient nur der Erneuerung, läuft nie ab und kann sonst nichts lesen oder ändern. Es lässt sich nur auf dieser Seite erzeugen. Die Umgebungseinstellungen stehen unter [On-Premise-Installation](/de/docs/on-premise).

## Verwandte Themen

- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [Air-Gapped-Erneuerung und Audit](/de/docs/license-chain-air-gapped)
- [On-Premise-Installation](/de/docs/on-premise)
