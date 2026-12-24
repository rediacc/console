---
title: "Abonnement & Lizenzierung"
description: "Wie Pläne, Maschinen und Repository-Lizenzen zusammenspielen und wie man die Lizenzierung über die CLI prüft und aktualisiert."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: de
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# Abonnement & Lizenzierung

Die Lizenzierung entscheidet, wie viele Maschinen ein Abonnement abdeckt und ob ein Repository angelegt, vergrößert oder gesichert werden darf. Drei Teile arbeiten zusammen. Der Account-Server signiert Lizenzen und verfolgt die Nutzung. `rdc` auf der Workstation fordert Lizenzen an und installiert sie über SSH auf Maschinen. Der Rediacc-Agent auf jeder Maschine validiert die installierte Lizenz lokal, ohne den Account-Server aufzurufen.

## Zwei Arten von Limits

- **Lizenzen** decken Maschinen ab: je bis zu 5 gleichzeitig. Eine neu hinzugefügte Maschine ist die ersten 7 Tage frei. Siehe [Maschinen und Cluster](/de/docs/subscription-licensing-slots).
- **Repository-Lizenzen** sind signierte Dateien, die ein Repository auf einer Maschine berechtigen. Sie tragen die Plangrenzen und ein Ablaufdatum. Siehe [Was jede Operation braucht](/de/docs/subscription-licensing-operations).

Die Plangrenzen stammen aus einer einzigen Tabelle im gemeinsamen Paket, und ein Test stellt sicher, dass die Zellen für Floating-Lizenzen und Teams auf der [Preisseite](/de/pricing) mit derselben Tabelle übereinstimmen.

| Plan | Floating-Lizenzen | Maschinen | Repository-Größe (GB) | Setups pro Monat | Benutzer | Repositories | CPUs pro Maschine |
|---|---|---|---|---|---|---|---|
| Kostenlose Lizenz | 1 | Beliebig viele | 3 | 0 | 1 | 1 | 16 |
| Kostenlos | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 bis {{limit:PROFESSIONAL.floatingMax}} | 5 pro Lizenz | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 bis {{limit:BUSINESS.floatingMax}} | 5 pro Lizenz | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Ohne Limit | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | ab {{limit:ENTERPRISE.floatingMin}} | 5 pro Lizenz | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Ohne Limit | Ohne Limit | Ohne Limit |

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

Das Setzen von `REDIACC_TOKEN` und `REDIACC_ACCOUNT_SERVER` in der Umgebung funktioniert ebenfalls. Begrenzen Sie das Token auf die Operationen, die die Automatisierung braucht. Die Aufteilung zwischen Workstation und Server beschreibt [Die CLI und der Server-Agent](/de/docs/rdc-vs-renet).

<a id="license-check"></a>

## Was die Lizenzprüfung sendet

`rdc` fordert beim Account-Server eine Lizenz an, wenn eine App erstellt, kopiert, verschoben oder wiederhergestellt wird. Die Maschine erneuert sie selbst, etwa alle 30 Tage oder etwa alle 4 Tage bei einer Kopie. Laufende Apps brauchen diesen Kontakt nie.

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
| Nur bei einer Free License: die Zustimmung zu den Nutzungsbedingungen | Nachweis | 3 Jahre |

Die IP-Adresse wird nicht mit einer Lizenz gespeichert. Bei einer Free License wird ein mit einem Schlüssel gebildeter Hash davon 72 Stunden aufbewahrt.

Eine Lizenzanfrage enthält weder Namen von Maschinen und Apps noch den Inhalt von Dateien. Davon getrennt schreibt `rdc` das [Aktivitätsprotokoll](/de/docs/account-security-activity) Ihrer Organisation: die Namen von Maschine und App, den Befehl, sein Ergebnis und einen Fehlertext, drei Monate aufbewahrt. Mit einem [eigenen Account-Server](/de/docs/on-premise) sprechen Maschinen nur mit diesem Server.

## Testphase und der Fallback auf den kostenlosen Tarif

Neue Registrierungen starten eine 14-tägige kostenlose Testphase mit Professional oder Business. Bei der Registrierung wird eine Kreditkarte erfasst, und die erste Abbuchung erfolgt erst am Ende der Testphase, sodass eine Kündigung davor nichts kostet. Pro Kunde ist eine Testphase möglich.

Der kostenlose Tarif (ein registriertes Konto ohne Gebühr) ist die dauerhafte Untergrenze und wird bei der Registrierung nicht zur Wahl angeboten. Ein Konto landet dort, wenn ein Abonnement endet: eine gekündigte Testphase, ein gekündigter kostenpflichtiger Plan oder eine fehlgeschlagene Zahlung. Konten, die vor dem Testmodell angelegt wurden, behalten ihren Zugang zum kostenlosen Tarif. Laufende Repositories funktionieren nach dem Ende eines Abonnements weiter. Was wann stoppt, steht unter [Was jede Operation braucht](/de/docs/subscription-licensing-operations).

Konten im Edge-Kanal laufen auf dem kostenlosen Tarif mit verdoppelten Limits und können keine kostenpflichtigen Pläne kaufen. Siehe [Release-Kanäle](/de/docs/release-channels).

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

## Evaluierungslizenzen

Der Reiter Trials der Kontoeinstellungen (**/account/eval-licenses**) listet Evaluierungslizenzen auf, die der Organisation ausgestellt wurden, meist von einem Rediacc-Partner, der einen Proof of Concept durchführt. Jede Zeile zeigt Edition, Ausstellungsdatum, Ablauf mit verbleibenden Tagen und Status. **Download** speichert die Lizenzdatei einer aktiven Evaluierung und ist nach dem Ablauf deaktiviert. Der Ablauf ist ein harter Stopp. E-Mail-Alarme folgen der Einstellung zum Ablauf von Evaluierungen unter [Portal-Hinweise und E-Mail-Benachrichtigungen](/de/docs/portal-notifications).

## Verwandte Themen

- [Maschinen und Cluster](/de/docs/subscription-licensing-slots)
- [Was jede Operation braucht](/de/docs/subscription-licensing-operations)
- [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [On-Premise-Installation](/de/docs/on-premise)
