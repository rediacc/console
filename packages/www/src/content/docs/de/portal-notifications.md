---
title: Portal-Hinweise und E-Mail-Benachrichtigungen
description: Die Seite Hinweise für Lizenz-, Backup- und Konto-Warnungen und die Seite Kommunikation, die festlegt, welche E-Mails das Portal versendet.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: de
sourceHash: "a7e3e674a54b3a09"
sourceCommit: "0e8161e5b7993fab22099313991f98621e821318"
---

# Portal-Hinweise und E-Mail-Benachrichtigungen

Das Portal meldet Ereignisse an zwei Stellen. „Hinweise“ ist die Liste im Portal mit Lizenz-, Backup- und Konto-Warnungen. „Kommunikation“ legt fest, welche dieser Ereignisse zusätzlich per E-Mail eintreffen.

## Hinweise

Die Seite Hinweise unter **/account/notices** zeigt, was Aufmerksamkeit braucht, ohne auf eine E-Mail zu warten: eine Lizenz kurz vor der Erneuerungsfrist, ein fehlgeschlagenes Backup, ein ablaufendes Zertifikat. Hinweise werden 180 Tage aufbewahrt. Die Glocke im Portal-Header zeigt die Zahl der ungelesenen Hinweise und öffnet die neuesten, „Alle anzeigen“ führt zur vollständigen Seite.

Wichtigste Aktionen:

- **Als gelesen markieren** und **Alle als gelesen markieren** setzen den Ungelesen-Status zurück.
- **Verwerfen** entfernt einen Hinweis aus der Liste.
- **Einträge anzeigen** klappt einen Hinweis auf, der mehrere Repositories oder Lizenzen bündelt. Repository-Namen erscheinen, sobald der Konfigurationsspeicher entsperrt ist. Bis dahin zeigt jeder Eintrag die ersten 8 Zeichen seiner GUID.
- **Zeitleiste öffnen** erscheint bei einem Hinweis zu einer forensischen Anomalie und springt zur Zeitleiste des betroffenen Repositorys.
- **Mehr laden** blättert weiter in den Verlauf zurück.

Ein Lizenzhinweis listet jede Lizenz mit Erneuerungsfrist und hartem Ablaufdatum sowie den genauen Befehl, der sie erneuert, etwa `rdc plan status`. Eine Lizenz, deren Repository nicht mehr existiert, wird mit `rdc plan retire <guid>` oder mit Verwerfen auf der Seite Plan entfernt.

### Popups

Ein neuer Hinweis erscheint außerdem als Popup unten rechts im Portal, jeweils in nur einem Browser-Tab. Hinweise, die schon vor dem ersten Besuch in einem Browser existierten, erscheinen nicht als Popup.

- **Als gelesen markieren** entfernt den Hinweis und die Zahl an der Glocke.
- **Schließen** blendet das Popup aus und lässt den Hinweis ungelesen.
- Info- und Warnungs-Popups verschwinden nach 10 Sekunden, pausiert bei Hover und Fokus. Kritische Popups bleiben, bis jemand reagiert.
- Höchstens drei erscheinen gleichzeitig, und ein `+N more` öffnet die Glocke.

Der Schalter **Show popups** unter **In the portal** auf der Seite Kommunikation schaltet Popups ab. Die Glocke bleibt unverändert.

## Kommunikation

Auf der Seite Kommunikation unter **/account/notifications** wählen Sie, welche E-Mails das Portal sendet. Die Einstellungen gelten pro Mitglied, und jeder Schalter wirkt sofort.

Die Seite hat drei Gruppen:

- **Sicherheit.** Änderungen an Passwort, E-Mail und Zwei-Faktor-Authentifizierung werden immer gesendet und tragen das Kennzeichen „Erforderlich“. Anmeldungen von neuen Geräten, Freigaben von CLI-Geräten, die Erstellung von API-Token, Sperren nach fehlgeschlagenen Anmeldungen und widerrufene Sitzungen lassen sich abschalten.
- **Organisation und Produkt.** Angenommene Einladungen, Rollen- und Teamänderungen, Erinnerungen zu Repository-Erneuerung und -Ablauf, Erinnerungen zur Lizenzerneuerung, Backup-Zustand, Ablauf von Zertifikaten, Evaluierungen und Delegierungszertifikaten sowie Warnungen zu forensischen Anomalien. Ein Ereignis wird nur gesendet, wenn es für die Rolle des Mitglieds relevant ist.
- **Newsletter.** Abonnieren oder Abbestellen steuert Produkt-Updates und Newsletter, unabhängig von den Konto-E-Mails oben.
