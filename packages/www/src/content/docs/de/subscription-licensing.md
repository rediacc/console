---
title: "Abonnement & Lizenzierung"
description: "Wie Pläne, Maschinen-Slots und Repository-Lizenzen zusammenspielen und wie man die Lizenzierung über die CLI prüft und aktualisiert."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: de
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Abonnement & Lizenzierung

Die Lizenzierung entscheidet, wie viele Maschinen ein Abonnement abdeckt und ob ein Repository angelegt, vergrößert oder gesichert werden darf. Drei Teile arbeiten zusammen. Der Account-Server signiert Lizenzen und verfolgt die Nutzung. `rdc` auf der Workstation fordert Lizenzen an und installiert sie über SSH auf Maschinen. Der Rediacc-Agent auf jeder Maschine validiert die installierte Lizenz lokal, ohne den Account-Server aufzurufen.

## Zwei Arten von Limits

- **Floating-Lizenzen** zählen gleichzeitig aktive Maschinen. Eine Maschine hält einen Slot, während sie einen Server erstellt, kopiert, verschiebt oder wiederherstellt oder eine Lizenz verlängert, und noch 5 Stunden danach; eine Lizenzaktualisierung, die nichts ändert, hält keinen. Ab dem 17. Januar 2027 deckt jede Lizenz bis zu 5 verschiedene Maschinen pro Kalendermonat (UTC) ab; bei einem kostenlos bereitgestellten Tarif sind es 3 pro Maschinen-Slot. Siehe [Maschinen-Slots und Cluster](/de/docs/subscription-licensing-slots).
- **Repository-Lizenzen** sind signierte Dateien, die ein Repository auf einer Maschine berechtigen. Sie tragen die Plangrenzen und ein Ablaufdatum. Siehe [Was jede Operation braucht](/de/docs/subscription-licensing-operations).

Die Plangrenzen stammen aus einer einzigen Tabelle im gemeinsamen Paket, und ein Test stellt sicher, dass die Zellen für Floating-Lizenzen und Teams auf der [Preisseite](/de/pricing) mit derselben Tabelle übereinstimmen. Jede Floating-Lizenz aktiviert jeweils eine Maschine.

| Plan | Floating-Lizenzen | Maschinen pro Lizenz | Repository-Größe (GB) | Setups pro Monat | Benutzer | Repositories | CPUs pro Maschine | Monatspreis pro Lizenz (USD) |
|---|---|---|---|---|---|---|---|---|
| Kostenlose Lizenz | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Kostenlos |
| Kostenlos | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Kostenlos |
| Professional | 1 bis {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 bis {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Ohne Limit | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | ab {{limit:ENTERPRISE.floatingMin}} | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Ohne Limit | Ohne Limit | Ohne Limit | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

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

- [Maschinen-Slots und Cluster](/de/docs/subscription-licensing-slots)
- [Was jede Operation braucht](/de/docs/subscription-licensing-operations)
- [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [On-Premise-Installation](/de/docs/on-premise)
