---
title: "Vorfallberichte: gestuft, signiert und überprüfbar"
description: "Frühwarnung, Meldung und Abschlussbericht für einen Vorfall als JSON, STIX 2.1 oder PDF erzeugen, signiert und überprüfbar, mit Feldern, die auf NIS2 und DSGVO abgebildet sind."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: de
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# Vorfallberichte

Ein erklärter Vorfall ([Reaktion auf Vorfälle](/de/docs/incident-response)) erzeugt drei gestufte Berichte zur Einreichung bei einer Aufsichtsbehörde. Die Berichte sind geplant und auf den von Rediacc gehosteten Konten noch nicht verfügbar. Rediacc erzeugt die Dokumente aus den Beweisen. Ob ein Vorfall erheblich oder meldepflichtig ist, bleibt die Einschätzung des Kunden, und jeder Bericht sagt das. Rediacc reicht im Namen des Kunden nichts ein.

## Stufen

Jede Stufe übernimmt die Abschnitte der vorigen.

| Stufe | Fällig | Ergänzt |
|---|---|---|
| Frühwarnung | 24 Stunden nach Kenntnis | Kopfzeile, Zeitleiste, Kompromittierungsindikatoren, vermutete böswillige und grenzüberschreitende Auswirkung |
| Meldung | 72 Stunden nach Kenntnis | Erste Bewertung, Datenauswirkung und ATT&CK-Techniken |
| Abschluss | Ein Kalendermonat nach der Meldung | Ursache und Abhilfemaßnahmen |

Der Abschlussbericht folgt auf eine Meldung, erzeugen Sie daher zuerst die Meldung. Jede Tatsache nennt, woher sie bekannt ist: in den Beweisen beobachtet, vom Kunden eingegeben oder abgeleitet. Eine abgeleitete Tatsache trägt eine Konfidenz und einen Grund. Bewertung, Datenkategorien, Mitgliedstaaten, vermutete Ursache, ergriffene Maßnahmen, Kontaktstelle und Techniken werden vor dem Erzeugen auf der Vorfallseite eingegeben.

## Einen Bericht erzeugen

Wo die Berichte verfügbar sind, werden sie so erstellt:

1. Öffnen Sie die Vorfallseite und füllen Sie die Kundenangaben für die Stufe aus.
2. Laden Sie die Stufe im benötigten Format herunter oder führen Sie aus:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` gilt nur zusammen mit `--stage` und steht standardmäßig auf `json`. Die Datei ist nach ihrer Berichts-ID benannt.

| Format | Verwendung |
|---|---|
| JSON | Die kanonische, überprüfbare Form |
| STIX 2.1 | Ein Bundle von Indikatoren für Threat-Intelligence-Werkzeuge |
| PDF | Ein lesbares Dokument mit dem Haftungsausschluss, einem QR-Code und dem Berichts-Hash in jeder Fußzeile |

PDF-Berichte gibt es in allen Sprachen der Website.

## Einen Bericht überprüfen

Jeder Bericht ist signiert, sodass jede Änderung nach der Signatur erkannt wird. Es gibt drei Prüfungen:

- **Prüfseite.** Der QR-Code im PDF öffnet `/account/verify/report/<id>`. Die Prüfung läuft im Browser, und es wird nichts hochgeladen. Eine JSON-Datei wird vollständig geprüft. Ein PDF lässt sich nur mit seinem Berichts-Hash abgleichen, überprüfen Sie daher das JSON, aus dem es stammt.
- **CLI.** Für einen JSON-Bericht:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Der Befehl endet mit `1`, wenn Inhalt oder Signatur nicht übereinstimmen.
- **Beweisstempel.** In jedem Bericht das Ergebnis von **Nachweise prüfen** für das Zeitfenster.

## Feldzuordnung

Berichtsfelder werden auf NIS2 Art. 23 Abs. 4 und DSGVO Art. 33 Abs. 3 abgebildet, sodass Inhalte ohne erneutes Tippen übernommen werden. Die DORA-Vorlage für schwerwiegende Vorfälle (Durchführungsverordnung (EU) 2025/302, Anhang I) ist ein eigener Berichtssatz mit eigenen nummerierten Feldern und wird nicht aus den NIS2-Stufen abgeleitet. Zum Beispiel wird der Zeitpunkt der Kenntnis auf NIS2 Art. 23 Abs. 4 Buchst. a und DSGVO Art. 33 Abs. 1 abgebildet und die Chronologie auf Art. 23 Abs. 4 Buchst. d und Art. 33 Abs. 3 Buchst. a. Ein Feld ohne Entsprechung in einem Regelwerk sagt, warum.

## Was ein Bericht nicht behauptet

- Flow-Datensätze belegen Volumen und Ziel, nicht den Inhalt.
- Ob der Vorfall erheblich oder meldepflichtig ist, ist die Einschätzung des Kunden.

## Verwandte Themen

- [Reaktion auf Vorfälle](/de/docs/incident-response)
- [Forensik](/de/docs/forensics)
- [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response)
