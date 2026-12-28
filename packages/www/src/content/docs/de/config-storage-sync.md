---
title: Config-Storage-Registrierung und -Synchronisierung
description: "Die CLI mit Config Storage verbinden, auch auf einem Server ohne Browser (mit einem Maschinen-Secret), offline lesen und Versionen wiederherstellen."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: de
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Registrierung und Synchronisierung

`rdc vault enable` verbindet die aktive CLI-Config mit dem verschlüsselten Store. Nach der Verbindung wird die Config bei jedem Befehl synchronisiert, Lesen funktioniert offline, und alte Versionen lassen sich wiederherstellen.

## Die CLI verbinden

1. Melden Sie sich mit `rdc auth login` an.
2. Führen Sie `rdc vault enable` aus. Die CLI gibt einen Link und einen **Kopplungscode** wie `7KQ2-M9XD-P4RT` aus.
3. Öffnen Sie den Link in einem Browser, der mit demselben Konto angemeldet ist, und geben Sie den Kopplungscode aus dem Terminal ein.
4. Entsperren Sie mit einem Entsperrschlüssel.
5. Die CLI legt ihren Geräteschlüssel im Schlüsselbund des Betriebssystems ab und meldet den Erfolg.

Die Anfrage läuft nach 10 Minuten ab, und Strg+C bricht sie ab. CLI und Browser sprechen nie direkt miteinander, daher funktioniert das auf einem Server ohne Browser, in WSL mit dem Browser unter Windows oder mit einem Telefon. Ein ausgetauschter Link besteht den Vergleich des Kopplungscodes nicht, und nichts wird freigegeben.

Ist der Store leer, befüllt das Aktivieren ihn aus der lokalen Config und holt sie zurück, um den Rundlauf zu beweisen. Ist die Serverkopie noch leer, etwa nach der Ersteinrichtung im Portal, bietet die CLI an, die lokale Config dorthin hochzuladen. Hat der Store schon Inhalt, gleicht das Aktivieren damit ab und bricht bei einer echten Abweichung ab, außer `--force` wird übergeben. `--config-id <id>` hängt an eine vorhandene Config an.

## Maschinen ohne Bildschirm

Ein Server oder CI-Runner ohne Browser registriert sich mit einem Maschinen-Secret.

1. Erzeugen Sie das Secret auf der Seite **Maschinengeheimnisse**, während der Store entsperrt ist. Das `RM1-`-Secret wird einmal mit seiner ID angezeigt und gilt für das im Portal ausgewählte Team.
2. Erstellen Sie für dasselbe Team ein API-Token mit dem Scope `config:enroll`. Mit dem Token eines anderen Teams lässt sich das Secret nicht registrieren.
3. Registrieren Sie:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Das Secret stammt aus `REDIACC_MACHINE_SECRET`, sonst von der Standardeingabe, sonst von einer verdeckten Abfrage, und ist nie ein Kommandozeilenargument. Ein Maschinen-Secret handelt als das Mitglied, das es erzeugt hat. Wird es widerrufen, enden neue Registrierungen und seine Token.

## Lesen und Schreiben offline

- **Lesen funktioniert offline** aus einem verschlüsselten Cache, mit einer Warnung zur Veraltung, die die zwischengespeicherte Version und Zeit nennt.
- **Schreiben erfordert den Server** und schlägt geschlossen fehl. Ein erfolgreicher Befehl bedeutet, dass die Änderung auf dem Server liegt.
- **Gleichzeitige Bearbeitungen** von zwei Maschinen werden durch Pull, Replay und Push zusammengeführt, sodass eine gleichzeitige Änderung andernorts nicht überschrieben wird.
- **Eine lokale Config** ohne `remote`-Block funktioniert vollständig offline.

## Versiegelter lokaler Cache

Eine Konfiguration mit aktiviertem Remote-Speicher wird standardmäßig auf dem Datenträger versiegelt. Jedes Geheimnis in der Cache-Datei liegt als Chiffretext unter einem zufälligen Schlüssel vor, der im Schlüsselbund des Betriebssystems liegt (Secret Service, Keychain, DPAPI oder der Linux-Kernel-Schlüsselbund). Öffentliche Felder wie Maschinen- und Repository-Namen bleiben lesbar, daher braucht ihre Auflistung keinen Schlüssel.

- **Versiegelt wird beim nächsten Schreibvorgang.** Eine vorhandene Remote-Konfiguration wird beim nächsten Speichern versiegelt, auch bei einer Cache-Aktualisierung, und ihre `.bak`-Kopie wird mit den versiegelten Bytes überschrieben. Eine lokale Konfiguration wird so nicht versiegelt.
- **Optionales Master-Passwort.** `rdc config master-password set` fügt ein Passwort zusätzlich zum Schlüsselbund-Schlüssel hinzu, `change` und `remove` verwalten es. Das Passwort wird über eine Eingabeaufforderung oder `--password-file` gelesen, nie über ein Wert-Flag.
- **Abmelden vom Versiegeln.** `rdc config seal off` lässt eine Konfiguration unversiegelt, `rdc config seal on` versiegelt sie wieder, und `rdc config seal status` zeigt den Zustand.
- **Geht der Schlüsselbund-Schlüssel verloren**, etwa nach einem Neustart, der den Linux-Kernel-Schlüsselbund leert, holt die CLI die Konfiguration erneut aus dem Speicher, versiegelt sie unter einem neuen Schlüssel und gibt einen Hinweis aus. Offline funktioniert das Auflisten weiter, und ein Lesezugriff auf Geheimnisse verweist auf `rdc vault refresh`. Das gespeicherte API-Token ist nach einem Schlüsselverlust nicht mehr lesbar, daher `rdc auth login` ausführen.
- **`REDIACC_SECRET_STORE=file` deaktiviert das Versiegeln.** Der Schlüssel läge im Klartext neben der Konfiguration, daher laufen Schreibvorgänge mit einem Hinweis unversiegelt weiter, und `rdc config seal on` schlägt fehl.
- **Das Deaktivieren des Speichers** mit `rdc vault disable` oder `--local` hebt die Versiegelung der Konfiguration auf und entfernt den Schlüsselbund-Eintrag.

## Was synchronisiert wird

Alles in einer Config wird synchronisiert, außer diesen gerätelokalen Feldern: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` und `account.e2ePublicKey`.

## Versionen und Wiederherstellung

Der Server hält die letzten 50 Versionen jeder Config.

```bash
rdc vault versions
rdc vault restore <version>
```

Eine Wiederherstellung veröffentlicht den alten Inhalt als neue Version über der aktuellen, und jedes Gerät erhält sie beim nächsten Pull. `rdc vault status` zeigt die Verbindung, und `rdc vault disable` trennt sie.

## Verwandte Themen

- [Config Storage](/de/docs/config-storage)
- [Schlüssel und Wiederherstellung](/de/docs/config-storage-keys)
- [Konfigurationsstruktur](/de/docs/architecture-config)
