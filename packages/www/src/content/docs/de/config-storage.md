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
sourceHash: "3e4b39aca00657ee"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Config Storage

Config Storage hält die CLI-Configs einer Organisation über Geräte und Teammitglieder hinweg synchron. Configs werden vor dem Upload auf dem Gerät verschlüsselt, sodass der Server nur Chiffretext speichert und nie einen Schlüssel besitzt, der einen öffnet. Die Seite [Sicherheit](/de/docs/config-storage-security) legt dar, wovor das schützt und wovor nicht.

## Wie es funktioniert

- **Organisationsschlüssel.** Ein Schlüssel verschlüsselt die Configs aller Teams, sofern die [Teamisolierung](#team-isolation) nicht aktiviert ist. Jedes Mitglied hält eine versiegelte Kopie.
- **Möglichkeiten zum Entsperren.** Ein Entsperrschlüssel, also ein Passkey, der den Tresor öffnet, oder der Recovery-Code. Eines von beiden genügt, um die Config zu öffnen.
- **Freigabeschlüssel.** Jeder Passkey. Er signiert gefährliche Befehle und öffnet nie die Config.

Das Entsperren gilt pro Gerät. Nach einmaligem Entsperren braucht die tägliche CLI-Arbeit keinen Passkey-Tipp mehr.

## Einrichten

Voraussetzungen: Zwei-Faktor-Authentifizierung für das Konto, ein Passkey-Anbieter mit PRF-Unterstützung (oder ein Telefon per QR-Code) sowie Chrome 133+, Edge 133+, Firefox 130+ oder Safari 17+.

1. Öffnen Sie **Tresor** in den Portaleinstellungen und klicken Sie auf **Tresor einrichten**.
2. Registrieren Sie einen Entsperrschlüssel und klicken Sie auf **Konfigurationsspeicher erstellen**.
3. Speichern Sie das **Recovery-Kit**. Ohne es wird die Einrichtung nicht abgeschlossen.
4. Fügen Sie auf einem weiteren Gerät einen eigenen Freigabeschlüssel hinzu, damit Freigaben auch beim Verlust eines Geräts noch funktionieren.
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
- **Auf eigenes Risiko erlauben.** Standardmäßig aus. Ein Owner oder Admin aktiviert es für die Organisation, danach schaltet es ein Mitglied für 15 Minuten bis 8 Stunden ein. Ein Banner bleibt sichtbar, bis es endet.
- **Nicht abgedeckt.** Grand-Repositories und das Löschen ganzer Repositories fragen auch, während „Auf eigenes Risiko erlauben“ eingeschaltet ist, und „Auf eigenes Risiko erlauben“ gilt nicht für Befehle, die eine KI vorschlägt. Die KI fragt Sie vor manchen Schritten, andere Schritte können ohne Frage laufen.

## Configs pro Team

Eine Organisationseinstellung legt fest, wie viele Configs ein Team halten darf. Ein Owner oder Admin ändert sie auf der Seite Tresor, nachdem er seine Identität bestätigt hat.

| Einstellung | Verhalten |
|---|---|
| **Eine** (Standard) | Jedes Team hält eine einzige Config. |
| **Mehrere** | Ein Team darf mehr als eine halten. |

- Organisationen, die bereits mehrere Configs für ein Team hielten, starten bei **Mehrere**. Das Zurückschalten auf **Eine** wird abgelehnt, solange ein Team mehr als eine hält.
- Die erste Config eines Teams ist sein **Standard**, und die Konsole öffnet sie. Das Löschen des Standards befördert die älteste verbleibende Config des Teams.
- Bei **Eine** bietet `rdc vault enable` bei einem Team, das schon eine Config hat, an, sich daran anzuhängen. Ohne Terminal endet es mit einem Fehler, der die Config-ID nennt. Führen Sie es mit `--config-id <id>` erneut aus, um anzuhängen.

## Configs benennen

Eine Config kann einen Namen tragen, etwa `prod-eu`. Der Name wird vor dem Hochladen im Browser oder in der CLI verschlüsselt, sodass der Server nur Chiffretext speichert und den Namen nie liest. Namen sind innerhalb eines Teams eindeutig, werden ohne Rücksicht auf Groß- und Kleinschreibung oder zusätzliche Leerzeichen verglichen und umfassen 1 bis 64 Zeichen. Eine Config ohne Namen zeigt ihre kurze ID.

```bash
rdc vault enable --name prod-eu
```

- **Vorhandener Name.** Die CLI hängt sich ohne Rückfrage an die Config dieses Namens im Team an.
- **Neuer Name.** Die CLI legt eine Config mit diesem Namen an.
- **Vergebener Name.** Der Befehl endet und nennt die ID der vorhandenen Config. Wählen Sie einen anderen Namen oder hängen Sie sich mit `--config-id <id>` an.
- **Standard.** Ohne `--name` gilt der Name der lokalen Config.

Im Portal versieht **Benennen** eine unbenannte Config mit einem Namen, und eine Umbenennung ändert ihn. Ein Schlüsselwechsel verschlüsselt jeden Namen neu.

## Änderungen anderer Mitglieder

Wenn ein anderes Mitglied pusht, erfährt das Portal innerhalb von fünf Minuten von der neuen Version, bei Fokus sofort, und jeder Lesende sieht, wer sie geschrieben hat.

- **Toast.** Ein entsperrtes Portal lädt die neuere Version selbstständig und zeigt einen Toast wie `v43 by <name>, 2 min ago: machines/x changed`, mit den ersten zwei geänderten Pfaden und der Anzahl der übrigen. Eine eigene Änderung, die auf einem anderen Computer oder mit der CLI vorgenommen wurde, erscheint als `v43 by you, outside this tab`. Ist der Name nicht bekannt, steht dort `a member of the organization`.
- **Gesperrt.** Ein gesperrtes Portal lädt nichts und zeigt `Config changed (v43 by <name>). Unlock to load.`, einmal pro Version, bei einer eigenen Änderung mit denselben Worten.
- **Editor-Merge.** Der Config-Editor überschreibt nie ungespeicherte Änderungen. Er zeigt ein Banner, dass eine neuere Version existiert, und führt beim Speichern zusammen: Änderungen an verschiedenen Feldern werden kombiniert, ein auf beiden Seiten geändertes Feld wird aufgelistet, damit jede Zeile die eigene Änderung behalten oder die andere Version übernehmen kann. Speichern bleibt deaktiviert, bis jede Zeile entschieden ist und das Ergebnis die Schemaprüfung besteht.
- **CLI.** `rdc vault status` zeigt die gecachte Version und die Version des Servers, mit Autor und Zeitpunkt. Offline gibt es `serverVersion: unknown` aus. Ein Push, der nach drei Versuchen weiterhin kollidiert, nennt Serverversion und Autor und verweist auf `rdc vault refresh`.

## Teamisolierung

Standardmäßig teilen sich die Configs aller Teams einen Organisationsschlüssel, und der Server entscheidet, wer welches Team liest. Ist die Teamisolierung aktiviert, hat jedes Team seinen eigenen Config-Store und seinen eigenen Schlüssel, sodass ein Mitglied eines Teams keinen Schlüssel zu den Configs eines anderen Teams besitzt.

Der Wechsel einer Organisation zu einem Store pro Team ist in dieser Version nicht verfügbar. Eine Organisation, die früher gewechselt hat, behält ihre Team-Stores und kann zurückwechseln.

### Was Mitglieder sehen

- **Portal.** Das nächste Entsperren öffnet die Stores der Teams des Mitglieds. Wenn das Mitglied einen Store zum ersten Mal öffnet, fragt das Portal nach dessen Tresorcode, den ein Inhaber oder Admin am Telefon oder persönlich vorliest.
- **CLI.** Der erste Befehl nach der Änderung meldet, dass die Config verschoben wurde. Hat das Gerät bereits Zugriff auf den Store des Teams, genügt es, den Befehl erneut auszuführen. Andernfalls zeigt die Meldung den auszuführenden Befehl `rdc vault enable` an.

### Ausschalten

Das kann nur ein Inhaber, unter `/account/config-storage/isolation` im Portal mit **Team-Isolation ausschalten**. Der Browser verschiebt jede gespeicherte Version zurück in den Store der Organisation und löscht die Team-Stores. Vorher gibt der Inhaber den Code jedes Mitglieds ein, das nur einen Team-Store hatte. Danach zeigt die Seite den Link, mit dem diese Mitglieder den Store der Organisation öffnen.

Bis das Verschieben abgeschlossen ist, sind die Team-Configs schreibgeschützt. Wird der Tab geschlossen, die Seite erneut öffnen: Sie macht mit den verbleibenden Teams weiter.

### Was sie nicht schützt

- **Frühere Kopien.** Wer den Organisationsschlüssel vor der Änderung besaß, kann weiterhin davor angelegte Kopien öffnen, etwa einen Offline-Cache oder ein Backup. Die Isolation schützt, was danach geschrieben wird.
- **Die Config auf Organisationsebene.** Sie ist nicht isoliert, ein Secret, das ein Team nicht sehen darf, gehört also nicht hinein.
- **Inhaber und Admins.** Sie können den Store jedes Teams öffnen.
- **Ein feindlicher Server.** Er liefert den Portalcode aus und könnte daher lesen, was der Browser entschlüsselt.

Nach der Änderung [den Organisationsschlüssel wechseln](/de/docs/config-storage-keys#change-the-organization-key), damit der alte Schlüssel ehemaliger Mitglieder die Config auf Organisationsebene nicht mehr öffnet.

## Noch nicht verfügbar

- Die Wahl einer anderen Standard-Config im Portal.
- Der Wechsel einer Organisation zu einem Config-Store pro Team.

## Verwandte Themen

- [Schlüssel und Wiederherstellung](/de/docs/config-storage-keys), Passkeys, Recovery-Kit, Mitglieder und Schlüsselwechsel
- [Registrierung und Synchronisierung](/de/docs/config-storage-sync), Registrierung ohne Bildschirm, Lesen offline, Versionen
- [Sicherheit](/de/docs/config-storage-security), Schutz, Grenzen und Fehlerbehebung
- [Sicherheitsmodell](/de/docs/security-model), wer was sehen kann
- [Web-Konsole](/de/docs/web-console), Entsperren im Browser
