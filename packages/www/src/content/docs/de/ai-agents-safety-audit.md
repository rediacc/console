---
title: Audit-Log für Aktionen von KI-Agenten
description: Das manipulationssichere lokale Audit-Log lesen und verifizieren, das jede Config-Änderung, jede Ablehnung und jedes Reveal über rdc festhält.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: de
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Jede Änderung der Konfiguration, jede Ablehnung und jede `--reveal`-Freigabe über `rdc` schreibt eine Zeile in ein lokales Audit-Log. Jede Zeile enthält den Hash der vorherigen Zeile, sodass das Bearbeiten oder Löschen einer beliebigen Zeile die Kette für alle folgenden Zeilen bricht. Das Log enthält nie Secret-Werte, daher lässt es sich bedenkenlos einem Sicherheitsprüfer zeigen oder einem Fehlerbericht beifügen. Die Kette hat eine Grenze: Das Log ist eine Datei auf dem Computer, auf dem `rdc` läuft. Wer diesen Computer kontrolliert, könnte also weiterhin die ganze Datei ersetzen.

## Was eine Zeile festhält

Jede Zeile ist JSON mit Zeitpunkt, Akteur (`human` oder `agent` mit den Signalen, die ihn identifiziert haben), Befehl, den berührten Config-Pfaden, dem Ergebnis und dem Hash der vorherigen Zeile. Das Ergebnis ist `ok`, `refused` (mit Grund) oder `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Das Log liegt im Rediacc-Config-Verzeichnis des Nutzers, ist nur für diesen Nutzer lesbar und rotiert bei 10 MB. Für Organisationen, die den verschlüsselten Config-Store nutzen, führt der Server pro Organisation und Tag eine zweite Kette.

## Das Log lesen

1. Letzte Einträge auflisten: `rdc config audit log --since 24h`.
2. Nach Pfad eingrenzen: `rdc config audit log --path '/credentials/*'`.
3. Nur Agentenaktionen anzeigen: `rdc config audit log --actor agent`.
4. Neue Einträge live verfolgen: `rdc config audit tail` (Strg+C beendet es).

## Die Kette verifizieren

Führen Sie `rdc config audit verify` aus. Es meldet entweder, dass die Kette über N Einträge intakt ist, oder die erste Zeile, in der die Datei bearbeitet oder beschädigt wurde.

## Was das Log nie enthält

- Secret-Werte im Klartext, Passphrasen, Token und SSH-Schlüssel.
- Den alten und den neuen Wert einer fehlgeschlagenen `--current`-Prüfung. Es erscheint nur das 8-stellige Digest-Präfix.

## Verwandte Themen

- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
- [Secrets, Schwärzung und Forks](/de/docs/ai-agents-safety-secrets)
- [Sicherheitsmodell](/de/docs/security-model)
