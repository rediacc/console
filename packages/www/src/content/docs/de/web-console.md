---
title: Web-Konsole
description: Die gesamte rdc-CLI aus dem Browser ausführen, mit Formularen, Ressourcen-Auswahlen, Freigaben und Ausführungsverlauf
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: de
sourceHash: "e8f995153b58eca2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Web-Konsole

Die Web-Konsole ist eine Browser-Oberfläche über der `rdc`-CLI unter `/account/console`. Sie wird aus dem CLI-Vertrag erzeugt, sodass jeder Befehl ein Formular, Validierung, Ressourcen-Auswahlen und eine Schaltfläche Run hat und neue Befehle automatisch erscheinen.

Die Konsole ist eine kostenpflichtige Funktion, im kostenlosen Tarif ausgeblendet und rollenbasiert abgesichert, sodass ein Organisations-Admin steuert, wer sie sieht.

## Die Config entsperren

Die Konsole liest Maschinen, Repositories und andere Ressourcen aus dem verschlüsselten [Config-Store](/de/docs/config-storage) und entschlüsselt sie nur im Browser.

- **Gesperrt** lassen sich der Befehlskatalog und jedes Formular durchsuchen.
- **Entsperrt** laufen Befehle, und die Auswahlen füllen sich aus der Config. Entsperren Sie mit einem PRF-Passkey oder dem Recovery-Code.

Ein Entsperren gilt für jeden offenen Tab, und ein Neuladen bleibt entsperrt. Secrets erscheinen maskiert, und jeweils ein Wert wird für 2 Minuten sichtbar gemacht. Die Config sperrt sich auf Anfrage, beim Abmelden oder nach der Leerlaufzeit, die das Mitglied wählt (5 Minuten bis 4 Stunden, Standard 30), begrenzt durch die Organisation. Hält ein Team mehrere Configs, öffnet die Konsole die Standard-Config des Teams. Siehe [Configs pro Team](/de/docs/config-storage#configs-per-team).

## Einen Befehl ausführen

1. Finden Sie den Befehl im Katalog oder mit der Befehlspalette (Cmd-K oder Strg-K).
2. Füllen Sie das Formular aus. Auswahlen listen Maschinen, Repositories, Datastores, Speicher, Cluster, Cloud-Anbieter und Backup-Strategien auf, und ein von Hand eingegebener Wert wird ebenfalls akzeptiert.
3. Klicken Sie auf **Run**. Der Befehl und nur die Secrets, die er braucht, gehen verschlüsselt an den Befehlsdienst, und die Ausgabe wird zurückgestreamt.
4. Kopieren Sie die entsprechende CLI-Befehlszeile, die das Formular zeigt, in ein Terminal oder Skript.

Auswahlen filtern abhängig: Die Wahl einer Maschine schränkt die Repository-Auswahl auf sie ein, und ein Ref-Builder setzt `name:tag@machine` zusammen. Einige Auswahlen führen live einen Befehl aus, zum Beispiel für Container auf einer Maschine.

Befehle, die nur die Config bearbeiten, etwa das Anlegen eines Maschineneintrags, laufen nicht remote. Die Konsole schickt sie an ihren Config-Editor, wo die Änderung wie jede Config-Bearbeitung verschlüsselt und gepusht wird. Welche Befehle remote laufen, steht unter [Proxy & Executor](/de/docs/proxy-and-executor).

## Freigaben

Ein gefährlicher Befehl ändert oder löscht Daten auf einer Maschine oder in einem Repository und braucht eine Freigabe.

- **Safe mode (Standard).** Die Konsole zeigt den vollständigen Befehl und verlangt einen Tipp mit dem Freigabeschlüssel, der für diesen Befehl einmal gilt.
- **Dangerously allow.** Aktiviert die Organisation es, schaltet es ein Mitglied für 15 Minuten bis 8 Stunden ein. Ein Banner zeigt die Endzeit, und es endet vorzeitig, wenn die Config sperrt.
- **Nicht abgedeckt.** Grand-Repositories und das Löschen ganzer Repositories fragen auch, während Dangerously allow eingeschaltet ist, und Dangerously allow gilt nicht für Befehle, die eine KI vorschlägt.

Standardmäßig gibt der Entsperr-Passkey auch frei. Siehe [Entsperrschlüssel und Freigabeschlüssel](/de/docs/config-storage#unlock-keys-and-approval-keys).

## Eine Maschine hinzufügen

Der Befehlsdienst verbindet sich nur mit Maschinen mit festgehaltener Host-Identität. Bei einer neuen Maschine bestätigt ein Admin einmal den Fingerabdruck, den die Konsole zeigt. Ein geänderter Host-Schlüssel wird abgelehnt, bis ein Admin den neuen bestätigt.

## Navigieren

- **Ressourcenseiten** listen Maschinen, Repositories und Jobs auf, mit Befehlen als Aktionen.
- **Ausführungsverlauf** hält vergangene Läufe pro Sitzung fest, um die Ausgabe zu prüfen und mit denselben Parametern erneut auszuführen.

## Verwandte Themen

- [Config Storage](/de/docs/config-storage)
- [Proxy & Executor](/de/docs/proxy-and-executor)
- [Sicherheitsmodell](/de/docs/security-model)
