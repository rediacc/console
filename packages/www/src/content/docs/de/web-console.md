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
sourceHash: "e6ce3d4fb23bbd02"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Web-Konsole

Die Web-Konsole ist eine Browser-Oberfläche über der `rdc`-CLI unter `/account/console`. Sie wird aus dem CLI-Vertrag erzeugt, sodass jeder Befehl ein Formular mit Validierung und Ressourcen-Auswahlen hat und neue Befehle automatisch erscheinen. Jeder Befehl, der [über einen Proxy laufen kann](/de/docs/proxy-and-executor#what-can-run-through-a-proxy), hat außerdem eine Schaltfläche **Ausführen**.

Die Konsole ist eine kostenpflichtige Funktion, im kostenlosen Tarif ausgeblendet und rollenbasiert abgesichert, sodass ein Organisations-Admin steuert, wer sie sieht.

## Die Config entsperren

Die Konsole liest Maschinen, Repositories und andere Ressourcen aus dem verschlüsselten [Config-Store](/de/docs/config-storage) und entschlüsselt sie im Browser.

- **Gesperrt** lassen sich der Befehlskatalog und jedes Formular durchsuchen.
- **Entsperrt** laufen Befehle, und die Auswahlen füllen sich aus der Config. Entsperren Sie mit einem Entsperrschlüssel oder dem Recovery-Code.

Ein Entsperren gilt für jeden offenen Tab, und ein Neuladen bleibt entsperrt. Secrets erscheinen maskiert, und jeweils ein Wert wird für 2 Minuten sichtbar gemacht. Die Config sperrt sich auf Anfrage, beim Abmelden oder nach der Leerlaufzeit, die das Mitglied wählt (5 Minuten bis 4 Stunden, standardmäßig 30 Minuten), begrenzt durch die Organisation. Hält ein Team mehrere Configs, öffnet die Konsole die Standard-Config des Teams. Siehe [Configs pro Team](/de/docs/config-storage#configs-per-team).

## Einen Befehl ausführen

1. Finden Sie den Befehl im Katalog oder mit der Befehlspalette (Cmd-K oder Strg-K).
2. Füllen Sie das Formular aus. Auswahlen listen Maschinen, Repositories, Datastores, Speicher, Cluster, Cloud-Anbieter und Backup-Strategien auf, und ein von Hand eingegebener Wert wird ebenfalls akzeptiert.
3. Klicken Sie auf **Ausführen**. Wo der Befehl zuerst nachfragt, steht die Frage auf der Seite unter dem Formular ([Freigaben](#approvals)). Der Befehl und die Schlüssel der Config-Teile, die der Dienst dafür öffnet, gehen verschlüsselt an den Befehlsdienst, und die Ausgabe wird zurückgestreamt. Siehe [was der gehostete Befehlsdienst öffnet, und für wie lange](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopieren Sie die entsprechende CLI-Befehlszeile, die das Formular zeigt, in ein Terminal oder Skript.

Ein Lauf wird als Karte angezeigt, mit seinen Schritten und seinem Ergebnis unter **Lauf** und dem ausgegebenen Text unter **Ausgabe**. Ein langer Befehl läuft im Hintergrund weiter, und die Seite kann verlassen werden. Sperrt die Config in der Zwischenzeit, bittet die Karte um das Entsperren und macht dann weiter.

Auswahlen filtern abhängig: Die Wahl einer Maschine schränkt die Repository-Auswahl auf sie ein, und ein Ref-Builder setzt `name:tag@machine` zusammen. Einige Auswahlen führen live einen Befehl aus, zum Beispiel für Container auf einer Maschine.

Viele Befehle, die die Config ändern, etwa `config set` oder `machine add`, laufen ebenfalls auf dem Befehlsdienst. Der Dienst gibt die Änderung zurück, und der Browser prüft und speichert sie. Befehle, die dort nicht laufen können, etwa `config edit`, gehen an den Config-Editor der Konsole, wo die Änderung verschlüsselt und gepusht wird. Welche Befehle remote laufen, steht unter [Proxy & Executor](/de/docs/proxy-and-executor).

## Einen Befehl eintippen

Das Textfeld des Assistenten nimmt auch Befehle an, auf seiner eigenen Seite und im Bereich neben jeder anderen Seite. Eine Zeile, die mit `rdc` beginnt, läuft direkt, und kein Modell wird befragt. Die Eingabe von `/` öffnet ein Menü mit den Befehlen und den Rezepten. Siehe [Befehle im Textfeld](/de/docs/ai-console#commands-in-the-text-box).

## Rezepte

Ein Rezept führt mit einer Frage nach der anderen durch eine Aufgabe, zum Beispiel einen ersten Server, eine Kopie einer App oder ein Backup mit Test. Rezepte stehen über der Liste aller Befehle, unter **Erste Schritte**, in einem leeren Chat und im Menü hinter `/`.

1. Wählen Sie ein Rezept. Eine Karte sagt, was es tut, welche Befehle es hier ausführt und was danach bleibt.
2. Beantworten Sie jede Frage mit **Ja** oder **Jetzt nicht**. Gefragt wird nur nach dem, was auf diesem System fehlt, und jeder Befehl verlangt die Freigaben, die er immer braucht.
3. Am Ende bietet das Rezept an, das Angelegte zu löschen oder zu behalten.

Ein Rezept läuft weiter, wenn eine andere Seite geöffnet wird. **Jetzt nicht** beendet es und nennt, was bis dahin angelegt wurde.

## Freigaben

Ein gefährlicher Befehl ändert oder löscht Daten auf einer Maschine oder in einem Repository und braucht eine Freigabe.

- **Safe mode (Standard).** Die Konsole zeigt den vollständigen Befehl und verlangt einen Tipp mit dem Freigabeschlüssel, der für diesen Befehl einmal gilt. Ein Befehl, der etwas zerstört, verlangt außerdem den von Hand eingetippten Namen seines Ziels.
- **Auf eigenes Risiko erlauben.** Aktiviert die Organisation es, schaltet es ein Mitglied für 15 Minuten bis 8 Stunden ein. Ein Banner zeigt die Endzeit, und es endet vorzeitig, wenn die Config sperrt.
- **Nicht abgedeckt.** Grand-Repositories und das Löschen ganzer Repositories fragen auch, während „Auf eigenes Risiko erlauben“ eingeschaltet ist, und „Auf eigenes Risiko erlauben“ gilt nicht für Befehle, die eine KI vorschlägt. Die KI fragt Sie vor manchen Schritten, andere Schritte können ohne Frage laufen.

Standardmäßig gibt der Entsperr-Passkey auch frei. Siehe [Entsperrschlüssel und Freigabeschlüssel](/de/docs/config-storage#unlock-keys-and-approval-keys).

## Eine Maschine hinzufügen

Der Befehlsdienst verbindet sich nur mit Maschinen mit festgehaltener Host-Identität. Bei einer neuen Maschine zeigt die Konsole den Fingerabdruck, und ein Admin bestätigt ihn einmal. Ein geänderter Host-Schlüssel wird abgelehnt, bis ein Admin den neuen bestätigt.

## Navigieren

- **Befehle** im Menü enthält die Rezepte, eine Kachel für jede Art von Ressource und alle Befehle.
- **Ressourcenseiten** listen Maschinen, Repositories und Jobs auf, mit Befehlen als Aktionen.
- **[Aufträge](/de/docs/portal-runs)** bewahrt die Befehle der letzten 30 Tage auf, um ein Ergebnis nachzusehen und einen Befehl erneut auszuführen.

## Verwandte Themen

- [Config Storage](/de/docs/config-storage)
- [Proxy & Executor](/de/docs/proxy-and-executor)
- [Sicherheitsmodell](/de/docs/security-model)
