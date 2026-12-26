---
title: "Air-Gapped-Erneuerung und Audit"
description: "Ein Delegierungszertifikat ohne ausgehenden Zugriff erneuern, geteilte Zertifikate erkennen und E-Mail für On-Premise-Server konfigurieren."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: de
sourceHash: "e0bfa479a963d287"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Air-Gapped-Erneuerung und Audit

Eine On-Premise-Installation ohne ausgehenden HTTPS-Zugriff erneuert ihr Delegierungszertifikat über eine signierte Datei, die von Hand transportiert wird.

## Ein Zertifikat offline erneuern

1. Wählen Sie auf der Admin-Seite der On-Premise-Installation **Download renewal request**. Die Datei enthält die lokale Kettenposition und ist von der Installation signiert.
2. Bringen Sie die Datei per USB oder verschlüsselter E-Mail auf eine Maschine mit Portalzugang.
3. Wählen Sie im Portal unter **/account/delegation-certs** **Upload renewal request** und die Datei.
4. Laden Sie das neue Zertifikat herunter und bringen Sie es zurück auf den On-Premise-Server.
5. Laden Sie es auf der Admin-Seite der On-Premise-Installation hoch.

Der Upstream lehnt eine Anfrage ab, die älter als 7 Tage ist, mit einem anderen Schlüssel als dem des aktiven Zertifikats signiert wurde oder für die es kein aktives Zertifikat zum Erneuern gibt. Eine Anfrage, die wegen einer Ketten-Abweichung abgelehnt wird, ist ein erkannter Fork (unten). Eine abgelehnte Anfrage lässt das aktuelle Zertifikat bestehen.

Die Installation stellt weiter Lizenzen aus, während die Datei unterwegs ist. Wird das neue Zertifikat hochgeladen, akzeptiert die Installation es, wenn es an einen bekannten Punkt im lokalen Ledger anknüpft. Ein Zertifikat, das der lokalen Kette voraus ist oder ihr widerspricht, wird mit `chain-ahead` oder `chain-fork` abgelehnt. Ein Schreibstopp ist nicht nötig.

## Fork-Erkennung

Zwei Server mit demselben Zertifikat bauen zwei verschiedene Ketten auf. Ein erneuertes Zertifikat nennt die Kettenposition des Servers, der es angefordert hat, und ein Server, dessen eigene Kette nicht zu dieser Position passt, lehnt es mit `chain-ahead` oder `chain-fork` ab. Der Upstream lehnt eine Erneuerung mit `CHAIN_FORK_DETECTED` ab, wenn die gemeldete Position einer Lizenz widerspricht, die er selbst für das Abonnement ausgestellt hat. Die Lizenzen, die ein On-Premise-Server ausstellt, sieht er nicht und bemerkt daher nicht jedes geteilte Zertifikat.

## Audit auf Anfrage

Zwischen den Erneuerungen gibt es kein automatisches Audit. Ist eine Kette zweifelhaft, kann der Rediacc-Support die von Ihnen gesendeten Kettenpositionen mit seinem eigenen Datensatz vergleichen. Die Antwort lautet gültig oder nennt die erste Sequenz, in der beide abweichen.

## E-Mail-Transport

Ein On-Premise-Server sendet Konto-E-Mails (Magic Links, Passwort-Zurücksetzungen, Sicherheitshinweise) über einen von zwei Transporten, beim Start mit `EMAIL_TRANSPORT` gewählt.

| Transport | Einstellungen |
|---|---|
| `ses` (Standard) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Jeder SMTP-Server funktioniert, etwa Exchange, Postfix, SendGrid oder Mailgun. Die Vorlagen sind bei allen Transporten identisch.

## Verwandte Themen

- [Delegierungszertifikate](/de/docs/license-chain-delegation)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [On-Premise-Installation](/de/docs/on-premise)
