---
title: Config Storage
description: Verschlüsselte Synchronisierung der CLI-Config über Geräte und Teammitglieder hinweg, mit Entsperrschlüsseln, Freigaben und Configs pro Team
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: de
sourceHash: "daf20c1e0a4bccaf"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Config Storage

Config Storage hält die CLI-Configs einer Organisation über Geräte und Teammitglieder hinweg synchron. Configs werden vor dem Upload auf dem Gerät verschlüsselt, sodass der Server nur Chiffretext speichert und nie einen Schlüssel besitzt, der einen öffnet. Die Seite [Sicherheit](/de/docs/config-storage-security) legt dar, wovor das schützt und wovor nicht.

## Wie es funktioniert

- **Organisationsschlüssel.** Ein Schlüssel verschlüsselt die Configs aller Teams. Jedes Mitglied hält eine versiegelte Kopie.
- **Entsperrschlüssel.** Ein PRF-Passkey oder der Recovery-Code. Jeder einzelne öffnet die Config.
- **Freigabeschlüssel.** Jeder Passkey. Er signiert gefährliche Befehle und öffnet nie die Config.

Das Entsperren gilt pro Gerät. Nach einmaligem Entsperren braucht die tägliche CLI-Arbeit keinen Passkey-Tipp mehr.

## Einrichten

Voraussetzungen: Zwei-Faktor-Authentifizierung für das Konto, ein Passkey-Anbieter mit PRF-Unterstützung (oder ein Telefon per QR-Code) sowie Chrome 133+, Edge 133+, Firefox 130+ oder Safari 17+.

1. Öffnen Sie **Config Storage** in der Seitenleiste des Portals und klicken Sie auf **Set Up Config Storage**.
2. Registrieren Sie einen Entsperrschlüssel und klicken Sie auf **Create config store**.
3. Speichern Sie das **Recovery-Kit**. Ohne es wird die Einrichtung nicht abgeschlossen.
4. Fügen Sie einen zweiten Entsperrschlüssel hinzu, damit der Verlust eines Geräts keine Aussperrung bedeutet.
5. Verbinden Sie die CLI:

```bash
rdc vault enable
```

Der Befehl gibt einen Link und einen Kopplungscode aus. Öffnen Sie den Link in einem Browser, der mit demselben Konto angemeldet ist, bestätigen Sie den Code und entsperren Sie. Einzelheiten stehen unter [Registrierung und Synchronisierung](/de/docs/config-storage-sync).

## Entsperrschlüssel und Freigabeschlüssel

Standardmäßig erledigt ein Passkey beide Aufgaben, wenn er entsperren kann. Ein Mitglied oder die ganze Organisation kann einen eigenen Freigabeschlüssel verlangen. Passkey-Kompatibilität und das Recovery-Kit stehen unter [Schlüssel und Wiederherstellung](/de/docs/config-storage-keys).

## Freigaben

Ein gefährlicher Befehl ändert oder löscht Daten auf einer Maschine oder in einem Repository.

- **Safe mode (Standard).** Jeder gefährliche Befehl verlangt einen Tipp mit dem Freigabeschlüssel, der für diesen Befehl einmal gilt.
- **Dangerously allow.** Standardmäßig aus. Ein Owner oder Admin aktiviert es für die Organisation, danach schaltet es ein Mitglied für 15 Minuten bis 8 Stunden ein. Ein Banner bleibt sichtbar, bis es endet.
- **Nicht abgedeckt.** Grand-Repositories und das Löschen ganzer Repositories fragen auch, während Dangerously allow eingeschaltet ist, und Dangerously allow gilt nicht für Befehle, die eine KI vorschlägt.

## Configs pro Team

Eine Organisationseinstellung legt fest, wie viele Configs ein Team halten darf. Ein Owner oder Admin ändert sie auf der Seite Config Storage, nachdem er seine Identität bestätigt hat.

| Einstellung | Verhalten |
|---|---|
| **One** (Standard) | Jedes Team hält eine einzige Config. |
| **Several** | Ein Team darf mehr als eine halten. |

- Organisationen, die bereits mehrere Configs für ein Team hielten, starten bei **Several**. Das Zurückschalten auf **One** wird abgelehnt, solange ein Team mehr als eine hält.
- Die erste Config eines Teams ist sein **Standard**, und die Konsole öffnet sie. Das Löschen des Standards befördert die älteste verbleibende Config des Teams.
- Bei **One** bietet `rdc vault enable` bei einem Team, das schon eine Config hat, an, sich daran anzuhängen. Ohne Terminal endet es mit einem Fehler, der die Config-ID nennt. Führen Sie es mit `--config-id <id>` erneut aus, um anzuhängen.

## Configs benennen

Eine Config kann einen Namen tragen, etwa `prod-eu`. Der Name wird vor dem Hochladen im Browser oder in der CLI verschlüsselt, sodass der Server nur Chiffretext speichert und den Namen nie liest. Namen sind innerhalb eines Teams eindeutig, werden ohne Rücksicht auf Groß- und Kleinschreibung oder zusätzliche Leerzeichen verglichen und umfassen 1 bis 64 Zeichen. Eine Config ohne Namen zeigt ihre kurze ID.

```bash
rdc vault enable --name prod-eu
```

- **Vorhandener Name.** Die CLI hängt sich ohne Rückfrage an die Config dieses Namens im Team an.
- **Neuer Name.** Die CLI legt eine Config mit diesem Namen an.
- **Vergebener Name.** Der Befehl endet und nennt die ID der vorhandenen Config. Wählen Sie einen anderen Namen oder hängen Sie sich mit `--config-id <id>` an.
- **Standard.** Ohne `--name` gilt der Name der lokalen Config.

Im Portal versieht **Name it** eine unbenannte Config mit einem Namen, und eine Umbenennung ändert ihn. Ein Schlüsselwechsel verschlüsselt jeden Namen neu.

## Änderungen anderer Mitglieder

Wenn ein anderes Mitglied pusht, erfährt das Portal innerhalb von fünf Minuten von der neuen Version, bei Fokus sofort, und jeder Lesende sieht, wer sie geschrieben hat.

- **Toast.** Ein entsperrtes Portal lädt die neuere Version selbstständig und zeigt einen Toast wie `v43 by <name>, 2 min ago: machines/x changed`, mit den ersten zwei geänderten Pfaden und der Anzahl der übrigen.
- **Gesperrt.** Ein gesperrtes Portal lädt nichts und zeigt `Config changed (v43 by <name>). Unlock to load.`, einmal pro Version.
- **Editor-Merge.** Der Config-Editor überschreibt nie ungespeicherte Änderungen. Er zeigt ein Banner, dass eine neuere Version existiert, und führt beim Speichern zusammen: Änderungen an verschiedenen Feldern werden kombiniert, ein auf beiden Seiten geändertes Feld wird aufgelistet, damit jede Zeile die eigene Änderung behalten oder die andere Version übernehmen kann. Speichern bleibt deaktiviert, bis jede Zeile entschieden ist und das Ergebnis die Schemaprüfung besteht.
- **CLI.** `rdc vault status` zeigt die gecachte Version und die Version des Servers, mit Autor und Zeitpunkt. Offline gibt es `serverVersion: unknown` aus. Ein Push, der nach drei Versuchen weiterhin kollidiert, nennt Serverversion und Autor und verweist auf `rdc vault refresh`.

## Teamisolierung

Ein Owner der Organisation kann jedem Team einen eigenen Config-Store mit eigenem Schlüssel geben. Der Owner bestätigt mit einem Passkey und lässt die Seite danach geöffnet, während der Browser jede gespeicherte Version der Team-Configs unter den neuen Schlüssel des Teams verschiebt. Am Ende wird einmalig ein Recovery-Kit angezeigt, das jeden neuen Store öffnet. Wer den Organisationsschlüssel vor der Umstellung besaß, behält ihn, sodass bereits Erfasstes lesbar bleibt; die Isolation schützt, was danach geschrieben wird.

## Noch nicht verfügbar

Die Wahl einer anderen Standard-Config im Portal ist noch nicht verfügbar. Solange die Teamisolierung nicht aktiviert ist, teilen sich die Configs aller Teams einen Organisationsschlüssel, und die Abgrenzung der Teams ist serverseitige Zugriffskontrolle statt kryptografischer Isolation.

## Verwandte Themen

- [Schlüssel und Wiederherstellung](/de/docs/config-storage-keys), Passkeys, Recovery-Kit, Mitglieder und Schlüsselwechsel
- [Registrierung und Synchronisierung](/de/docs/config-storage-sync), Registrierung ohne Bildschirm, Lesen offline, Versionen
- [Sicherheit](/de/docs/config-storage-security), Schutz, Grenzen und Fehlerbehebung
- [Sicherheitsmodell](/de/docs/security-model), wer was sehen kann
- [Web-Konsole](/de/docs/web-console), Entsperren im Browser
