---
title: Config-Storage-Registrierung und -Synchronisierung
description: Die CLI mit Config Storage verbinden, Maschinen ohne Bildschirm registrieren, offline lesen und Versionen wiederherstellen
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: de
sourceHash: "c105feffbce711ba"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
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

Ist der Store leer, befüllt das Aktivieren ihn aus der lokalen Config und holt sie zurück, um den Rundlauf zu beweisen. Hat der Store schon Inhalt, gleicht das Aktivieren damit ab und bricht bei einer echten Abweichung ab, außer `--force` wird übergeben. `--config-id <id>` hängt an eine vorhandene Config an.

## Maschinen ohne Bildschirm

Ein Server oder CI-Runner ohne Browser registriert sich mit einem Maschinen-Secret.

1. Erzeugen Sie das Secret auf der Seite **Machine secrets**, während der Store entsperrt ist. Das `RM1-`-Secret wird einmal mit seiner ID angezeigt und gilt für die Organisation, ein Team oder eine Config.
2. Erstellen Sie ein API-Token mit dem Scope `config:enroll`.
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
