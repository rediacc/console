---
title: "Abonnement & Lizenzierung"
description: "Wie Tarife, Maschinen und Repository-Lizenzen zusammenspielen und wie man die Lizenzierung über die CLI prüft und aktualisiert."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: de
sourceHash: "bbce4734116655b2"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Abonnement & Lizenzierung

Die Lizenzierung entscheidet, wie viele Maschinen ein Abonnement abdeckt und ob ein Repository angelegt, vergrößert oder gesichert werden darf. Drei Teile arbeiten zusammen. Der Account-Server signiert Lizenzen und verfolgt die Nutzung. `rdc` auf der Workstation fordert Lizenzen an und installiert sie über SSH auf Maschinen. Der Rediacc-Agent auf jeder Maschine validiert die installierte Lizenz lokal, ohne den Account-Server aufzurufen.

## Zwei Arten von Limits

- **Lizenzen** decken Maschinen ab: jede Lizenz deckt bis zu 5 Maschinen gleichzeitig ab. Eine neu hinzugefügte Maschine ist die ersten 7 Tage frei. Siehe [Maschinen und Cluster](/de/docs/subscription-licensing-slots).
- **Repository-Lizenzen** sind signierte Dateien, die ein Repository auf einer Maschine berechtigen. Sie tragen die Plangrenzen und ein Ablaufdatum. Siehe [Was jede Operation braucht](/de/docs/subscription-licensing-operations).

Die Plangrenzen stammen aus einer einzigen Tabelle im gemeinsamen Paket, und ein Test stellt sicher, dass die Zellen für Lizenzen und Teams auf der [Preisseite](/de/pricing) mit derselben Tabelle übereinstimmen. Enterprise wird von einem zertifizierten Partner im Land des Kunden oder direkt von Rediacc verkauft.

| Tarif | Lizenzen | Maschinen | Repository-Größe (GB) | Setups pro Monat | Benutzer | Repositories | CPUs pro Maschine |
|---|---|---|---|---|---|---|---|
| Kostenlose Lizenz | 1 | Beliebig viele | 3 | 0 | 1 | 1 | 16 |
| Kostenlos | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 bis {{limit:PROFESSIONAL.floatingMax}} | 5 pro Lizenz | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} pro Lizenz | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 bis {{limit:BUSINESS.floatingMax}} | 5 pro Lizenz | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} pro Lizenz | Ohne Limit | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | ab {{limit:ENTERPRISE.floatingMin}} | 5 pro Lizenz | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} pro Lizenz | Ohne Limit | Ohne Limit | Ohne Limit |

Repository-Größe und Setups pro Monat sind bei Enterprise Standardwerte, die ein Enterprise-Angebot erhöhen kann.

## Wie ein Repository-Befehl lizenziert wird

1. Melden Sie sich mit `rdc auth login` an.
2. Führen Sie einen Repository-Befehl wie `rdc repo create` oder `rdc repo up` aus.
3. Fehlt die erforderliche Lizenz oder ist sie abgelaufen, fordert `rdc` beim Account-Server eine neue an.
4. `rdc` schreibt die signierte Lizenz auf die Maschine, die sie lokal validiert, bevor die Operation weitergeht.

Findet eine erste lizenzierte Operation keine Lizenz, startet sie in einem interaktiven Terminal eine Autorisierungsübergabe: Die CLI gibt eine URL aus, versucht den Browser zu öffnen und versucht es nach der Genehmigung einmal erneut. Nicht interaktive Umgebungen warten nie auf einen Browser. Sie brauchen stattdessen ein Token mit Scope:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Das Setzen von `REDIACC_TOKEN` und `REDIACC_ACCOUNT_SERVER` in der Umgebung funktioniert ebenfalls. Begrenzen Sie das Token auf die Operationen, die die Automatisierung braucht. Die Aufteilung zwischen Workstation und Server beschreibt [Die CLI und der Server-Agent](/de/docs/cli-and-server-agent).

<a id="license-check"></a>

## Was die Lizenzprüfung sendet

`rdc` fordert beim Account-Server eine Lizenz an, wenn eine App erstellt, kopiert, verschoben oder wiederhergestellt wird. Die Maschine erneuert sie selbst, etwa alle 30 Tage oder etwa alle 4 Tage bei einer Kopie. Die Lizenz ohne Konto wird alle 48 Stunden erneuert. Laufende Apps brauchen diesen Kontakt nie.

| Gesendet | Zweck | Aufbewahrt |
|---|---|---|
| Ein Maschinencode: ein Hash aus Hardware-ID, System-ID und den Adressen der Netzwerkkarten | Die Lizenz an die Maschine binden und Maschinen zählen | 13 Monate nach der letzten Nutzung |
| Die Zahl der CPUs | Die Maschinengröße des Tarifs prüfen | 400 Tage |
| Die IDs der App und ihres Originals, ob sie Original oder Kopie ist, und die gewünschte Größe | Die richtige Lizenz ausstellen | Im Lizenzverlauf 13 Monate nach der letzten Lizenz der App, oder so lange wie der Verlauf, wenn zur App keine Organisation gespeichert ist. Der Rest 400 Tage |
| Die ID der App, gespeichert mit der Organisation, der sie gehört | Eigene Daten des Kunden jederzeit wiederherstellen und vor Missbrauch schützen | Solange das Konto besteht, danach 24 Monate eine Prüfsumme der ID ohne das Konto. Bei einer Free License hat die ID kein Enddatum: eine solche Lizenz je App |
| Die ID des Speichers | Die Lizenz daran binden | 400 Tage |
| Bei Apps, die nicht aus einer einzelnen verschlüsselten Disk bestehen, etwa Kubernetes: Typ, Größe, Änderungszeit und Zugriffsrechte des Speichers. Sonst die ID der verschlüsselten Disk | Erkennen, wenn eine Lizenz anderswo genutzt wird | Nicht aufbewahrt |
| Das angemeldete Konto | Wissen, wer angefragt hat | 400 Tage |
| Ob die Arbeit neu oder eine Wiederherstellung ist, und von welcher App | Eine Wiederherstellung wartet nie | Nicht aufbewahrt |
| Ob `rdc` für einen KI-Agenten läuft | Die Maschine wird als Maschine des Agenten geführt | So lange wie die Maschine |
| Bei einer Erneuerung die aktuelle Lizenz oder ihre Datumsangaben | Die Erneuerung belegen und überspringen, was noch nicht fällig ist | Nicht aufbewahrt |
| Die Version von `rdc` | Zu alte Versionen ablehnen | Nicht aufbewahrt. Bei einer Free License 3 Jahre, zusammen mit der Zustimmung |
| Nur bei einer Free License: die Zustimmung zu den Nutzungsbedingungen und die Erklärung zu den gesperrten Ländern | Nachweis | Die Zustimmung 3 Jahre, die Erklärung 5 Jahre ab dem Ende des Jahres, in dem sie abgegeben wurde |

Die IP-Adresse wird nicht mit einer Lizenz gespeichert. Bei einer Free License wird ein mit einem Schlüssel gebildeter Hash davon 72 Stunden aufbewahrt. Das Land der Adresse entscheidet, ob dort eine neue Lizenz möglich ist. Wir bewahren das Land so lange auf wie die Erklärung. Siehe [Gesperrte Länder](/de/docs/installation#closed-countries).

Eine Lizenzanfrage enthält weder Namen von Maschinen und Apps noch den Inhalt von Dateien. Davon getrennt schreibt `rdc` das [Aktivitätsprotokoll](/de/docs/account-security-activity) Ihrer Organisation: die Namen von Maschine und App, den Befehl, sein Ergebnis und einen Fehlertext, drei Monate aufbewahrt. Mit einem [eigenen Account-Server](/de/docs/on-premise) sprechen Maschinen nur mit diesem Server.

## Wie kostenpflichtige Tarife beginnen, sich verlängern und enden

Kostenpflichtige Tarife starten sofort und werden in Rechnung gestellt. Die Zahlung ist innerhalb von 14 Tagen fällig. Ist die Rechnung etwa 7 Tage danach noch offen, kehrt das Konto zu dem Tarif zurück, der bereits bezahlt war, sonst zu einem kostenlosen Tarif. Die erste Lizenz eines Unternehmers, der im Kontoportal ein Jahr bestellt und nie eine Rechnung an uns bezahlt hat, beginnt mit einem früheren Enddatum, das die Bestellseite nennt. Mit der Zahlung erhält sie die volle Laufzeit ab dem ersten Tag. Eine Testphase gibt es für kostenpflichtige Tarife nicht. Ein zertifizierter Rediacc-Partner kann einem Kunden, der Enterprise ernsthaft in Betracht zieht, eine Testlizenz ausstellen: bis zu 30 Tage auf bis zu 10 Maschinen, einmal pro Kunde.

Ein Monatstarif verlängert sich per Rechnung. Die Rechnung für den nächsten Monat kommt 14 Tage vor dem Ende des bezahlten Monats und ist an dessen letztem Tag fällig. Inhaber und Admins bekommen Erinnerungen per E-Mail. Ab dem Fälligkeitstag zeigt ihnen auch das Portal, was noch offen ist, die Bankverbindung und den Tag, an dem sich der Tarif ändern würde.

Auch der Jahrestarif eines Unternehmens verlängert sich per Rechnung. Eine E-Mail 60 Tage vorher nennt den Preis des nächsten Jahres. Die Rechnung kommt 30 Tage vor dem Ende des bezahlten Jahres und ist an dessen letztem Tag fällig. Der Jahrestarif einer Privatperson endet nach seinem Jahr: Etwa einen Monat vorher kommt eine E-Mail, und derselbe Tarif kann ab dann neu bestellt werden, ohne dass bezahlte Tage verloren gehen.

Ändern sich die Nutzungsbedingungen, läuft ein bezahlter Tarif bis zum Ende des bezahlten Zeitraums zu der angenommenen Fassung weiter. Der nächste Zeitraum wird berechnet, sobald ein Inhaber oder Admin die neue Fassung angenommen hat.

Der kostenlose Tarif (ein registriertes Konto ohne Gebühr) ist der Start jedes neuen Kontos und die dauerhafte Untergrenze. Ein Konto kehrt dorthin zurück, wenn ein kostenpflichtiges Abonnement endet, durch Kündigung oder eine unbezahlte Rechnung. Laufende Repositories funktionieren nach dem Ende eines Abonnements weiter. Was wann stoppt, steht unter [Was jede Operation braucht](/de/docs/subscription-licensing-operations).

Die Kanäle Edge und Stable haben dasselbe Konto, dieselben Tarife und dieselben Limits. Siehe [Release-Kanäle](/de/docs/release-channels).

## Bestellungen, Preise und Umsatzsteuer

Die Bestellseite fragt, wer bestellt: ein Unternehmen, eine öffentliche Stelle oder eine andere Organisation, oder eine Privatperson. Über der Bestellschaltfläche zeigt sie den Tarif, die Zahl der Lizenzen, den Abrechnungszeitraum, den Preis, die USt. und wann sich der Tarif verlängert oder endet. Das Land der Rechnungsanschrift bestimmt die Währung: Euro in der Europäischen Union, Island, Liechtenstein, Norwegen, der Schweiz, dem Vereinigten Königreich, Andorra, Monaco, San Marino und dem Vatikan, US-Dollar überall sonst. Gibt es für ein Land mehr als eine Währung, lässt sie sich auf der Bestellseite und im Menü **Standort und Sprache** wählen. Der Preis kommt dann aus der Liste dieser Währung und die USt. aus dem Land der Rechnungsanschrift. Ein bezahlter Zeitraum behält seine Währung. Rechnungen werden per Überweisung bezahlt.

| Wer bestellt | Angezeigter Preis | USt. auf der Rechnung |
|---|---|---|
| Unternehmen in einem anderen EU-Land, USt-IdNr. bestätigt | Ohne USt. | Keine, das Unternehmen meldet sie selbst an (Reverse Charge) |
| Unternehmen außerhalb der EU | Ohne USt. | Keine, es sei denn, das Recht des Landes oder Bundesstaats verlangt dort eine Steuer; sie wird vor der Bestellung angezeigt |
| Jedes andere Unternehmen | Ohne USt. | Kommt hinzu und wird vor der Bestellung angezeigt |
| Privatperson in der EU | Gesamtpreis mit USt. | Enthalten und auf der Rechnung ausgewiesen |
| Privatperson außerhalb der EU | Gesamtpreis | Die Steuer dieses Landes, soweit eine anfällt, und auf der Rechnung ausgewiesen |

Privatkunden können Professional und Business monatlich oder jährlich bestellen. Die Seite [Wo Rediacc verfügbar ist](/de/availability) zeigt für jedes Land, was Unternehmen und Privatkunden bestellen können und warum etwas noch nicht möglich ist. Enterprise, Angebote, KI-Guthaben, Wartungsrichtlinien und kostenpflichtige Dienstleistungen gibt es nur für Unternehmen und andere Organisationen. Die [Preisseite](/de/pricing) zeigt unter **Privatperson (mit USt.)** den Gesamtpreis für jedes EU-Land. Die Preise für Unternehmen auf jener Seite sind ohne USt.

Mehr Lizenzen oder ein Wechsel von Professional zu Business gelten sofort. Berechnet wird nur die Differenz für die restlichen Tage des bezahlten Zeitraums, und dessen Ende bleibt. Bleibt diese Rechnung unbezahlt, wird nur die Änderung rückgängig gemacht und der bezahlte Tarif läuft weiter. Ein Wechsel von monatlicher zu jährlicher Abrechnung beginnt einen neuen Zeitraum, und die nicht genutzten Tage des bezahlten Monats werden von der neuen Rechnung abgezogen. Weniger Lizenzen sind ab dem nächsten Zeitraum über den Support möglich.

## Kündigen und widerrufen

Ein kostenpflichtiger Tarif lässt sich jederzeit kündigen. Er läuft bis zum Ende des bereits bezahlten Zeitraums, und es kommt keine weitere Rechnung. Es gibt drei Wege:

1. Der Inhaber kündigt auf der Abonnementseite des Portals (**/account/subscription**). Bis zum letzten Tag lässt sich die Kündigung dort zurücknehmen.
2. Die Seite [Verträge hier kündigen](/de/cancel-contract) geht ohne Anmeldung. Sie ist unten auf jeder Seite der Website verlinkt.
3. Eine E-Mail an [contact@rediacc.com](mailto:contact@rediacc.com).

Das Portal und die Seite bestätigen den Eingang sofort per E-Mail mit Datum und Uhrzeit. Nach einer Erklärung auf der Seite bekommt auch der Inhaber des Kontos eine E-Mail mit einer Schaltfläche, die sie ausführt. Ohne die Schaltfläche erledigt es ein Mensch, und die Erklärung zählt ab dem Zeitpunkt ihres Eingangs.

Eine Privatperson kann eine Bestellung außerdem innerhalb von 14 Tagen ohne Grund widerrufen, im Portal oder auf der Seite [Vertrag widerrufen](/de/withdraw-contract). Bezahltes Geld kommt innerhalb von 14 Tagen per Überweisung zurück. Nutzungstage werden nur berechnet, wenn der Kunde bei der Bestellung verlangt hat, vor dem Ende dieser 14 Tage zu beginnen. Das Konto hat dann wieder den Tarif, den es vor der Bestellung hatte. Nach einem Widerruf beginnt der nächste Tarif derselben Person, sobald die Zahlung eingegangen ist.

## Lizenzen prüfen und aktualisieren

Den Abonnementstatus oder den Status einer Maschine anzeigen:

```bash
rdc plan status
rdc plan status -m <machine>
```

Die Lizenz eines Repositorys auf einer Maschine aktualisieren:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Die Ref bei `--repo` muss sich in der lokalen `rdc`-Config auflösen lassen. Ein Repository, das auf der Maschine gefunden wird, aber in der Config fehlt, wird als Fehlschlag gemeldet. Für Details zur installierten Lizenz, einschließlich des Erneuerungsstatus, führen Sie `rdc machine status <machine> --licenses` aus.

## Testlizenzen

Der Reiter Test licenses der Kontoeinstellungen (**/account/eval-licenses**) listet Testlizenzen auf, die der Organisation ausgestellt wurden, meist von einem Rediacc-Partner, der einen Proof of Concept durchführt. Jede Zeile zeigt Edition, Ausstellungsdatum, Ablauf mit verbleibenden Tagen und Status. **Herunterladen** speichert die Lizenzdatei einer aktiven Testlizenz und ist nach dem Ablauf deaktiviert. Der Ablauf ist ein harter Stopp. E-Mail-Alarme folgen der Einstellung zum Ablauf von Testlizenzen unter [Portal-Hinweise und E-Mail-Benachrichtigungen](/de/docs/portal-notifications).

## Weiterempfehlen und profitieren

Ist das Programm geöffnet, finden Geschäftskunden im Portal **/account/refer**. Dort stehen ein persönlicher Link und ein kurzer Text zum Teilen. Die Seite nennt die Prämie, also Geld von einer Rechnung oder mehr Repositories, und auch die geworbene Person kann eine erhalten. Die Regeln dort sagen, wann die Prämie kommt und ob es eine Obergrenze gibt. Keine Prämie gibt es für eigene Konten oder das eigene Unternehmen und nicht für jemanden, den ein Rediacc-Partner vorgestellt hat. Eine neu geworbene Person wird unter Umständen zuerst von einer Person geprüft.

Geld von einer Rechnung wirkt auf zwei Arten. Für die geworbene Person ist es ein Nachlass und mindert den Preis vor Umsatzsteuer. Für den Kunden, der den Link geteilt hat, ist es eine Prämie: Die Umsatzsteuer wird auf den vollen Preis berechnet, und die Prämie wird vom Gesamtbetrag abgezogen. Die Rechnung zeigt sie unter dem Gesamtbetrag. Die Prämie ist ein Betrag in US-Dollar. Eine Rechnung in Euro zeigt denselben Wert in Euro, zum Kurs der Euro-Preisliste. Ist die Rechnung niedriger, verfällt der Rest.

Wer durch einen Partner von Rediacc erfahren hat, kann dessen Partnercode auf der Abonnementseite eingeben. Die dort angezeigte Frist zählt ab der ersten Registrierung des Unternehmens, nicht jedes einzelnen Kontos. Er ist kein Rabattcode.

## Verwandte Themen

- [Maschinen und Cluster](/de/docs/subscription-licensing-slots)
- [Was jede Operation braucht](/de/docs/subscription-licensing-operations)
- [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [On-Premise-Installation](/de/docs/on-premise)
