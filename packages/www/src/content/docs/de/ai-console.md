---
title: KI im Webportal
description: "Der KI-Chat im Portal: was er kann, wann er vor einer Änderung fragt und wann nicht, die KI-Anbieter sowie Nutzung und Guthaben."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: de
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Das Webportal enthält drei KI-Seiten: den Assistenten-Chat, die Anbieterliste, aus der der Chat schöpft, und eine Seite, die die Modellnutzung und das Guthaben für Rediacc AI ausweist. Der Chat liest sein KI-Profil aus der verschlüsselten Config, daher ist das Senden deaktiviert, solange die Config gesperrt ist ([Config Storage](/de/docs/config-storage)).

**Ändert der Chat etwas, ohne zu fragen?** Manches schon. Vor manchen Schritten fragt er, andere Änderungen nimmt er ohne Rückfrage vor, etwa Backup-Snapshots, Forks und Änderungen in einem Fork. Die Regeln stehen unter [Assistenten-Chat](#assistant-chat).

## Assistenten-Chat

Der Chat unter **/account/console/ai** ist ein Gespräch mit einem Modell, das die Infrastruktur der Organisation über dieselben Befehle wie die [Web-Konsole](/de/docs/web-console) lesen und bedienen kann. Er beantwortet Fragen wie, welche Repositories laufen, wann jedes Backup zuletzt lief oder ob etwas nicht gesund ist, und handelt auf Grundlage der Antwort.

1. Öffnen Sie den Chat und tippen Sie eine Frage oder eine Anweisung. Mit Stop beenden Sie eine Antwort, die noch gestreamt wird. [Befehle](#commands-in-the-text-box) gehören in dasselbe Feld.
2. Um eine Ressource nicht benennen zu müssen, öffnen Sie den Chat von einer Maschinen- oder Repository-Seite aus, die sie als Kontext anhängt.
3. Wählen Sie optional Modell und Effort. Beide übernehmen standardmäßig das Anbieterprofil und gelten für die nächste Nachricht.
4. Prüfen Sie jeden Befehl, den der Chat zur Freigabe zurückhält. Der Chat zeigt den vollständigen Befehl, und eine Freigabe führt diesen Befehl einmal aus. Manche Freigaben erfordern einen Tipp auf den Passkey. „Auf eigenes Risiko erlauben“ gilt nicht für Befehle, die die KI vorschlägt ([Freigaben](/de/docs/config-storage#approvals)).

Die KI kann sich irren. Vor manchen Schritten fragt sie, andere Schritte können ohne Rückfrage laufen: Sie liest Logs und Dateien, erstellt Backup-Snapshots, legt Forks an und nimmt in einem Fork Änderungen vor, die sich rückgängig machen lassen. Ein Shell-Befehl, der in einem Fork erlaubt ist, kann dort Dateien löschen. Sorgen Sie vor dem Start für ein getestetes Backup.

Eine bearbeitete Nachricht behält die frühere Version, und die Versionspfeile wechseln zwischen den Zweigen. Konversationen werden nach letzter Nutzung aufgelistet und lassen sich anheften, wieder öffnen und löschen. Zum Öffnen einer gespeicherten Konversation muss die Config entsperrt sein. Token-Zähler neben einer Antwort zeigen Eingabe- und Ausgabe-Token, und ein Guthaben-Chip zeigt den Stand, wenn Rediacc AI der Anbieter ist.

## Befehle im Textfeld

Das Textfeld des Chats nimmt neben Worten auch Befehle an. Ein Befehl läuft direkt, und kein Modell wird befragt. Das funktioniert auch dort, wo kein KI-Anbieter eingerichtet ist.

1. Tippen Sie `rdc` und ein Leerzeichen. Das Feld wird zu einer Befehlszeile mit Vorschlägen. Oder tippen Sie `/` für ein Menü mit dem, was der Chat kann, etwa die Befehle, die Rezepte, die Aufträge, ein neuer Chat und die Hilfe. Wenn Sie danach weitertippen, wird auch ein passender Befehl gefunden.
2. Drücken Sie Enter, um die Zeile auszuführen. Ein Befehl, der eine Freigabe braucht, fragt zuerst nach, wie überall in der Konsole. Eine Zeile, in der etwas fehlt, läuft nicht, und **Als Formular ausfüllen** öffnet ihr Formular an Ort und Stelle.
3. Fügen Sie mehrere Zeilen ein, die jeweils mit `rdc` beginnen, um eine Liste zu erhalten. Sie zeigt jeden Schritt und was ihm im Weg steht, bevor der erste läuft, und der erste, der fehlschlägt, stoppt den Rest.
4. Drücken Sie im leeren Feld die Pfeiltaste nach oben, um den letzten Befehl zurückzuholen.

Ein bekannter Befehl ohne `rdc` wird nur als Befehl angeboten. Enter sendet ihn als Worte an den Assistenten. **Stattdessen den Assistenten fragen** tut dasselbe mit einer Zeile, die mit `rdc` beginnt.

**Liest der Assistent diese Befehle?** Mit der nächsten Nachricht, ja: Der Befehl und bis zu 4.000 Zeichen seiner Ausgabe gehen an den KI-Anbieter. Jeder Befehl sagt das, und ein Klick hält ihn vom Assistenten fern. **Meine Befehle dem Assistenten vorenthalten** im Einstellungsmenü des Chats tut das für alle Befehle einer Person. Inhaber und Administratoren können es auf der Seite der KI-Anbieter für alle Mitglieder tun.

Befehle, die laufen, während keine Konversation offen ist, stehen unter **Meine Befehle**. Der Assistent liest sie nie.

**Was läuft gerade?** Solange ein Befehl läuft, unbemerkt fehlgeschlagen ist oder auf eine Antwort wartet, zeigt das ein kleines Zeichen neben der Senden-Schaltfläche an. Ein Klick darauf oder `/runs` im leeren Feld öffnet über dem Feld eine kurze Liste, aus der sich jeder Auftrag öffnen lässt. Auf anderen Seiten steht das Zeichen neben der Schaltfläche des Assistenten. Alle Aufträge der letzten 30 Tage stehen unter [Aufträge](/de/docs/portal-runs).

## Portal-Einstellungen im Chat

Der Chat kann beim Portal selbst helfen. Er antwortet mit Schaltflächen und Karten, die die Seite zeichnet, und nichts wird vor einem Klick geöffnet oder geändert.

1. **Eine Einstellung finden.** Fragen Sie, wo eine Einstellung ist, zum Beispiel „Wo füge ich ein Mitglied hinzu?“. Die Antwort hat die Schaltfläche **Zeig mir**, die die Seite öffnet und die Einstellung kurz einrahmt. Wenn eine Rolle eine Seite nicht öffnen kann, sagt der Chat, wer es kann.
2. **Sicherheitstipps bekommen.** Fragen Sie „Was würde uns sicherer machen?“. Inhaber und Admins sehen höchstens drei offene Punkte der [Sicherheits-Checkliste](/de/docs/organization-security), jeden mit einer Schaltfläche zu seiner Seite. Diese Liste erstellt der Browser, und die KI sieht sie nicht.
3. **Eine persönliche Einstellung ändern.** Bitten Sie um eine andere Sprache des Portals, ein dunkles oder helles Design oder darum, Popup-Hinweise ein- oder auszuschalten. Eine Karte zeigt den alten und den neuen Wert. **Ändern** setzt ihn, und **Rückgängig machen** stellt den alten Wert wieder her.
4. **Eine Regel strenger machen.** Inhaber und Admins können die Zwei-Faktor-Authentifizierung für alle verlangen oder eine kürzere Inaktivitätszeit einstellen. Die Karte sagt zuerst, wen die Regel betrifft, und jede Änderung braucht einen Passkey. Lockern lässt sich eine Regel nur auf ihrer eigenen Seite.

Der Chat ändert keine Mitglieder, Rollen, Tarife, Zahlungen, Passwörter und auch nicht den Tresor. Er nennt die Seite, auf der eine Person das tut. Geben Sie keine Passwörter, Schlüssel oder Wiederherstellungscodes in den Chat ein, denn der Chat wird gespeichert.

## KI-Anbieter

Die Liste unter **/account/console/ai-providers** legt fest, welche Modelle der Assistent nutzen kann. Ein Anbieter ist ein Profil: ein Preset (etwa Anthropic oder ein eigener Endpunkt), eine Basis-URL, ein Modell, eine maximale Ausgabegröße und ein optionaler Standard-Effort. Schlüssel werden in die verschlüsselte Config geschrieben, und der Kontoserver speichert sie nur in verschlüsselter Form. Für den KI-Chat öffnet der gehostete Befehlsdienst nur den Schlüssel des gerade verwendeten Anbieters, in seinem Arbeitsspeicher ([was er öffnet, und für wie lange](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Bei einem selbst gehosteten Befehlsdienst kann Rediacc sie nicht öffnen.

1. Wählen Sie **Anbieter hinzufügen**, füllen Sie das Profil aus und speichern Sie. Edit ändert ein bestehendes Profil, und ein leerer Schlüssel behält den gespeicherten.
2. Wählen Sie **Testen**. Ein echter Aufruf muss ein Test-Tool verwenden und antworten. Das Ergebnis zeigt bestanden oder fehlgeschlagen mit Grund, den HTTP-Status, die Latenz und die beobachteten Fähigkeiten (Streaming, Tools).
3. Mit **Als Standard festlegen** legen Sie das Profil fest, mit dem der Assistent startet. **Entfernen** löscht es aus der Config.

Anbieter gelten pro Config. Organisationsanbieter gelten für jedes Team ohne eigene, und Teamanbieter haben für dieses Team Vorrang. Owner und Admins verwalten die Anbieter der Organisation, Team-Admins die ihres Teams. Der Modellrichtlinien-Block auf derselben Seite schränkt ein, welche Modelle Mitglieder nutzen dürfen.

Mit jeder Nachricht sendet der Assistent dem Modell die Sprache des Portals und die Rolle der Person, die schreibt. Ein Inhaber oder Administrator kann einschalten, dass auch der Name dieser Person, die Namen ihrer Teams und der Name der Organisation gesendet werden. Anfangs ist dies ausgeschaltet. Zum Einschalten braucht es einen Passkey. E-Mail-Adressen werden nicht hinzugefügt. Das Modell kann diese Angaben in einer Antwort wiederholen, und Antworten werden mit dem Chat gespeichert.

## Rediacc AI

Rediacc AI ist für den Enterprise-Tarif geplant und noch nicht verfügbar. Damit braucht eine Organisation keinen eigenen Anbieterschlüssel. Rediacc wählt das Modell, und die Aufrufe werden mit Guthaben bezahlt. Angeboten wird es künftig mit dem Enterprise-Tarif, in den Ländern, die der Anbieter des Modells erlaubt.

1. Sobald es verfügbar ist, öffnet ein Inhaber oder Administrator **/account/ai-credits** und nimmt den Text zu Rediacc AI für die Organisation an. Mitglieder können den Text lesen.
2. Die Einwilligung kann auf derselben Seite oder per E-Mail an [contact@rediacc.com](mailto:contact@rediacc.com) widerrufen werden. Rediacc AI wird dann für die Organisation abgeschaltet.

Anthropic Ireland, Limited beantwortet den Chat, und Cloudflare, Inc. leitet ihn weiter. Beide sind Unterauftragsverarbeiter von Rediacc, und der [Auftragsverarbeitungsvertrag](/de/data-processing-agreement) nennt sie. Bekannte Geheimnisse werden vorher maskiert; unbekannte Geheimnisse und personenbezogene Daten nicht. Geheimnisse mit weniger als sechs Zeichen werden nicht immer maskiert. Nutzen Sie Rediacc AI nicht mit besonderen Kategorien personenbezogener Daten (zum Beispiel Gesundheitsdaten) oder mit Informationen, die einem Berufsgeheimnis unterliegen. Die [Datenschutzerklärung](/de/privacy-policy) sagt, wie lange Text und Aufzeichnungen aufbewahrt werden.

## KI-Nutzung und Guthaben

Die Seite unter **/account/ai-credits**, als Reiter AI in den Kontoeinstellungen angezeigt, weist die Modellnutzung und das Guthaben für Rediacc AI aus.

1. Wählen Sie einen Zeitraum. Er legt das Fenster für jede Tabelle fest.
2. Lesen Sie die Nutzung nach Tag, Modell und Mitglied ab: Aufrufe, fehlgeschlagene Aufrufe sowie Eingabe-, Ausgabe- und gecachte Token. Owner und Admins sehen jedes Mitglied, Member nur sich selbst.
3. Mit **Als CSV exportieren** laden Sie den Zeitraum herunter.

Bei Tarifen mit Rediacc AI zeigen die Guthaben-Kontingente, was gewährt wurde, wann jedes abläuft und in welchem Zustand es ist (active, expired oder refunded). Ein niedriger Stand wird markiert, und Guthaben werden über den Support aufgeladen. Die Seite weist darauf hin, wenn Rediacc AI für die Organisation aus oder für alle pausiert ist. Auch die Nutzung über die eigenen Anbieterschlüssel der Organisation erscheint hier.

## Verwandte Themen

- [Agentische Operationen](/de/docs/agentic-operations)
- [Web-Konsole](/de/docs/web-console)
- [Config Storage](/de/docs/config-storage)
