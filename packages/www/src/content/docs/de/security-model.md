---
title: Sicherheitsmodell
description: Wer in Config Storage was sehen kann, wie Schlüssel abgegrenzt sind, wie gefährliche Befehle freigegeben werden und was sich wiederherstellen lässt.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: de
sourceHash: "638ac64c9e89f4d0"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Sicherheitsmodell

Diese Seite legt dar, was Config Storage schützt, welcher Schlüssel was öffnet, wie gefährliche Befehle freigegeben werden und was sich wiederherstellen lässt. Die Einrichtung steht unter [Config Storage](/de/docs/config-storage), Sitzungen und Token unter [Kontosicherheit & API](/de/docs/account-security).

## Die Regel

Ein Organisationsschlüssel verschlüsselt die Configs aller Teams. Der Server speichert nur Chiffretext. Er hält nie den Organisationsschlüssel, das Entsperr-Secret eines Mitglieds oder den privaten Schlüssel eines Mitglieds, sodass er keine Config entschlüsseln kann.

## Wer was sehen kann

![Schlüsselhierarchie](/img/security-key-hierarchy.svg)

![Wer Config-Inhalte sehen kann](/img/security-who-can-see.svg)

| Angreifer hält | Sieht Config-Inhalt | Warum |
|---|---|---|
| Nur eine Datenbankkopie | Nein | Config-Daten werden nicht in der Datenbank gespeichert |
| Die Datenbank und den Objektspeicher | Nein | Die eigenen Schichten des Servers genügen ohne den Entsperrschlüssel eines Mitglieds nicht |
| Eine vollständige Kompromittierung des Servers | Nein | Auf dem Server liegen weder Organisationsschlüssel noch Entsperr-Secret noch privater Schlüssel |
| Das Gerät eines entfernten Mitglieds | Was bereits abgerufen wurde | Der nächste Schlüsselwechsel gibt ihm nichts mehr |
| Eine geleakte Agenten-URL | Eine Config, als dieser Benutzer | Siehe [Sicherheitsmodell: Agenten und Richtlinie](/de/docs/security-model-agents) |

Der Server sieht weiterhin Metadaten (Config-IDs, Teams, Versionen, Zeitstempel, Größen) und kann Anfragen ablehnen, verzögern oder löschen. Jeder gespeicherte Blob ist an seinen Store, seine Config, sein Team und seine Version gebunden, sodass der Server keinen unbemerkt austauschen oder bearbeiten kann, und die CLI lehnt eine Version ab, die älter ist als eine, die sie schon gesehen hat.

## Schlüsselbereich

![Schlüsselbereich](/img/security-key-scope.svg)

- Ein Config-Store und ein Organisationsschlüssel pro Organisation. Teams sind serverseitige Zugriffskontrolle, keine getrennten Schlüssel.
- Jedes Mitglied hat einen persönlichen Schlüssel, der Zugang zum Organisationsschlüssel gibt, und jeder Entsperrschlüssel des Mitglieds (Passkeys und der Recovery-Code) öffnet ihn.
- Jede Config hat einen eigenen Inhaltsschlüssel, sodass ein Grant für eine Config keine andere öffnet.
- Ein Maschinen-Secret registriert eine Maschine ohne Bildschirm und handelt als das Mitglied, das es erzeugt hat.

## Freigaben und Passkeys

Jeder gefährliche Befehl braucht einen Tipp mit einem Freigabeschlüssel, und die Organisation kann zeitlich begrenzte Ausnahmen erlauben. Rollen und Modi stehen unter [Sicherheitsmodell: Freigaben, Schlüsselwechsel und Wiederherstellung](/de/docs/security-model-approvals). Jedes Mitglied behält den Recovery-Code und einen zweiten Entsperrschlüssel.

## Richtlinie

Eine Organisationsrichtlinie, eingeengt durch eine Teamrichtlinie, ist die Obergrenze dafür, was ein Agent tun darf. Sie wird verschlüsselt gespeichert, sodass der Server sie nicht lesen kann. Nur Owner und Admins (und Team-Admins für ihr Team) schreiben sie, mit 2FA, einer Elevated-Sitzung und einer Genehmigung. Einzelheiten stehen unter [Sicherheitsmodell: Agenten und Richtlinie](/de/docs/security-model-agents#policy).

## Agenten und Remote-MCP

Eine Remote-MCP-URL trägt den Schlüssel einer Config und läuft standardmäßig nach 7 Tagen ab. Eine geleakte URL handelt als dieser Benutzer auf dieser einen Config, bis sie abläuft oder widerrufen wird. Einzelheiten stehen unter [Sicherheitsmodell: Agenten und Richtlinie](/de/docs/security-model-agents#agents-and-remote-mcp).

## Schlüsselwechsel

Der Wechsel des Organisationsschlüssels verschlüsselt jede Config neu, und entfernte Mitglieder erhalten nichts ([Einzelheiten](/de/docs/security-model-approvals#key-change)).

## Was sich wiederherstellen lässt

Ein verlorenes Gerät oder verlorene Entsperrschlüssel lassen sich über den zweiten Entsperrschlüssel oder das Recovery-Kit wiederherstellen. Ein Mitglied, das alles verliert, wird von einem Owner oder Admin erneut hinzugefügt. Verliert der letzte Schlüsselinhaber alles, lässt sich nichts wiederherstellen. Siehe [Wiederherstellung](/de/docs/security-model-approvals#what-is-recoverable).

## Verwandte Themen

- [Sicherheitsmodell: Agenten und Richtlinie](/de/docs/security-model-agents)
- [Sicherheitsmodell: Freigaben, Schlüsselwechsel und Wiederherstellung](/de/docs/security-model-approvals)
- [Sicherheitsmodell: Konsole und Browser](/de/docs/security-model-console)
- [Config Storage](/de/docs/config-storage)
- [Kontosicherheit & API](/de/docs/account-security)
