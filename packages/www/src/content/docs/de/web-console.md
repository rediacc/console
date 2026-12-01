---
title: Web-Konsole
description: Die gesamte rdc-CLI aus dem Browser bedienen, mit Formularen, Ressourcen-Auswahlfeldern, Freigaben und Ausführungsverlauf
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: de
sourceHash: "4b1ca8c6ba7c7344"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Web-Konsole

Die Web-Konsole ist eine Browser-Oberfläche für die gesamte `rdc`-CLI. Jeder CLI-Befehl erscheint in der Konsole mit einem Formular, Validierung, Ressourcen-Auswahlfeldern und einem Ausführen-Button. Die Konsole wird aus dem CLI-Vertrag generiert: Jeder Befehl der CLI ist auch in der Konsole vorhanden, und neue Befehle tauchen automatisch auf.

Sie finden sie im Webportal unter `/account/console`.

## Verfügbarkeit

Die Web-Konsole ist eine kostenpflichtige Funktion. Sie ist in den bezahlten Tarifen enthalten und im Community-Tarif ausgeblendet. Der Zugriff ist zusätzlich rollenbasiert, sodass ein Organisations-Admin steuert, wer sie sieht.

## Zusammenspiel mit dem Konfigurationsspeicher

Die Konsole liest Ressourcen (Maschinen, Repositories und so weiter) aus dem verschlüsselten Konfigurationsspeicher und entschlüsselt sie ausschließlich im Browser.

- **Solange gesperrt**, stehen der vollständige Befehlskatalog sowie das Formular und die Parameter jedes Befehls zum Durchsuchen offen.
- **Um Befehle auszuführen und Auswahlfelder zu nutzen**, wird die Konfiguration zuerst mit einem Entsperrschlüssel geöffnet: einem Passkey mit PRF oder dem Wiederherstellungscode (siehe [Konfigurationsspeicher](/de/docs/config-storage)).

Der Organisationsschlüssel bleibt in einem Hintergrund-Worker des Browsers und lässt sich nicht exportieren. Eine Entsperrung gilt für alle offenen Tabs, und nach einem Neuladen bleibt die Konsole entsperrt. Geheimnisse erscheinen maskiert, und jeweils ein Wert wird für 2 Minuten angezeigt. Die Konfiguration sperrt sich auf Wunsch, beim Abmelden oder nach der Leerlaufzeit, die das Mitglied wählt (5 Minuten bis 4 Stunden, Standard 30), begrenzt durch die Vorgabe der Organisation.

## Ressourcen-Auswahlfelder

Nach dem Entsperren ersetzen Auswahlfelder die Freitextfelder in den Befehlsformularen. Sie werden aus der entschlüsselten Konfiguration gespeist: Maschinen, Repositories, Datastores, Speicher, Cluster, Cloud-Anbieter und Backup-Strategien. Einige Auswahlfelder werden stattdessen live aufgelöst, indem ein Befehl läuft, zum Beispiel Container auf einer Maschine oder Snapshots in einem Datastore.

Die Auswahlfelder filtern abhängig voneinander: Wer eine Maschine wählt, schränkt das Repository-Feld auf diese Maschine ein. Für Repository-Referenzen setzt ein Ref-Builder die vollständige Form `name:tag@machine` aus den einzelnen Auswahlen zusammen. Auswahlfelder sind Vorschläge, keine Vorgaben: Auch ein von Hand eingetippter Wert wird akzeptiert.

## Befehle ausführen

Der Ausführen-Button sendet den Befehl Ende-zu-Ende versiegelt an den Befehlsdienst, zusammen mit nur den Geheimnissen, die dieser Befehl braucht. Der Dienst führt ihn aus, streamt die Ausgabe versiegelt zurück und vergisst die Geheimnisse, sobald der Befehl endet. Wie das funktioniert und welche Befehle so laufen, steht unter [Proxy und Executor](/de/docs/proxy-and-executor).

Befehle, die nur die Konfiguration bearbeiten (etwa das Anlegen eines Maschineneintrags), laufen gar nicht remote. Die Konsole leitet sie an den eingebauten Konfigurationseditor weiter, wo die Änderung wie jede andere Konfigurationsänderung verschlüsselt und gepusht wird.

Jedes Formular zeigt außerdem die äquivalente CLI-Befehlszeile, sodass sich alles, was in der Konsole zusammengestellt wurde, direkt in ein Terminal oder Skript übernehmen lässt.

## Freigaben

Ein gefährlicher Befehl, der Daten auf einer Maschine oder in einem Repository ändert oder löscht, braucht eine Freigabe.

- **Sicherer Modus (Standard).** Die Konsole zeigt den vollständigen Befehl und verlangt einen Fingertipp mit dem Freigabeschlüssel. Die Freigabe gilt für genau diesen Befehl, einmalig.
- **Dangerously allow.** Sobald die Organisation es aktiviert, schaltet ein Mitglied es für 15 Minuten bis 8 Stunden ein. Gefährliche Befehle laufen dann ohne Fingertipp, ein Banner zeigt auf jeder Seite die Endzeit, und es endet vorzeitig, wenn sich die Konfiguration sperrt.
- **Fragt immer.** Grand-Repositories, das Löschen ganzer Repositories und jeder Befehl, den eine KI vorschlägt, verlangen in jedem Modus eine Freigabe.

Ein Freigabeschlüssel ist jeder Passkey; standardmäßig gibt auch der Entsperr-Passkey frei. Siehe [Konfigurationsspeicher](/de/docs/config-storage#unlock-keys-and-approval-keys).

## Maschinen und Host-Identität

Der Befehlsdienst verbindet sich nur mit Maschinen, deren Host-Identität erfasst ist. Bei einer neuen Maschine erfasst ein Admin sie einmalig: Die Konsole scannt den Host-Schlüssel der Maschine und zeigt dessen Fingerabdruck, und der Admin bestätigt ihn. Eine Maschine, deren Host-Schlüssel sich ändert, wird abgelehnt, bis ein Admin den neuen bestätigt.

## Sich zurechtfinden

- **Ressourcenseiten**: Maschinen, Repositories und Jobs haben jeweils Listen- und Detailseiten, an denen die passenden Befehle als Aktionen hängen.
- **Befehlspalette**: Mit Cmd-K (Strg-K) springen Sie per Name zu jedem Befehl oder jeder Ressource.
- **Ausführungsverlauf**: Frühere Ausführungen werden pro Sitzung aufbewahrt, um die Ausgabe zu prüfen und mit denselben Parametern erneut auszuführen.

## Verwandte Seiten

- [Konfigurationsspeicher](/de/docs/config-storage), Einrichten und Entsperren des verschlüsselten Konfigurationsspeichers
- [Proxy und Executor](/de/docs/proxy-and-executor), das Ausführungsmodell hinter dem Ausführen-Button
- [Sicherheitsmodell](/de/docs/security-model), Freigaben, der Befehlsdienst und was der Browser schützt
