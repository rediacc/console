---
title: Jobs, Tickets und Polling
description: Wie Befehle der Maschinenebene als Jobs laufen, wie sich Clients wieder anhängen und was mit Folgeschritten geschieht
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: de
sourceHash: "5d54f2b562339fb8"
sourceCommit: "6f53ade754bc4d862d71534073d628924fd4a04f"
---

# Jobs, Tickets und Polling

Jeder Befehl der Maschinenebene läuft auf der Maschine als Job. Eine unterbrochene Verbindung stoppt die Arbeit nie, und jeder Client kann den Job über seine ID wieder aufnehmen. Das Ausführungsmodell beschreibt [Proxy & Executor](/de/docs/proxy-and-executor).

## Anhängefenster

Der Executor streamt die Ereignisse eines Jobs bis zu 20 Sekunden lang, mit einem Heartbeat alle 10 Sekunden, solange es ruhig ist.

- Ein Job, der innerhalb des Fensters endet, liefert sein Ergebnis in derselben Anfrage zurück.
- Ein längerer Job liefert `state: running` mit der Job-ID zurück, nach einer Zeile, die die Maschine und sich überlappende Jobs nennt.

Der Client fragt dann Ereignisse nach der letzten gesehenen Zeile ab, mit wachsenden Abständen zwischen leeren Antworten, und kann den Job abbrechen. Beide Aufrufe wenden dieselbe Richtlinie an wie der Befehl, der ihn gestartet hat.

## Jobs über die CLI verwalten

Jeder Aufruf schreibt ein Ticket in das Config-Verzeichnis der CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` endet mit dem Exit-Code des Jobs. Wenn der Job erfolgreich war, aber ein Folgeschritt fehlschlug oder noch aussteht, endet der Befehl mit 1. Strg+C beim Verfolgen löst sich, ohne abzubrechen.

## Folgeschritte

Arbeit, die auf einen Job folgt, etwa das Festhalten eines Ergebnisses in der Config oder das Ausgeben einer Liste, ist ein **Schritt**, der auf dem Ticket und auf der Maschine festgehalten wird. Ein Schritt läuft einmal, an dem Ort, der das Ende des Jobs zuerst sieht: der Befehl selbst, `rdc job wait`, der Hinweis des nächsten Befehls oder die Abfrage des Executors.

- Ein Erfolgsschritt läuft nur, wenn der Job erfolgreich war. Ein Fehlschlagsschritt, etwa ein Rollback, läuft nur, wenn er fehlschlug oder abgebrochen wurde.
- Ein Job, der innerhalb des Anhängefensters endet, schließt seine Schritte ab, auch wenn der Client die Verbindung getrennt hat.
- Schritte laufen nur für die Config, die den Job gestartet hat. Jede andere Config zeigt `N steps pending for config <name>`.
- Der Hinweis des nächsten Befehls führt ausstehende Schritte bis zu 20 Sekunden lang aus, nur bei interaktiven Textläufen. Unter `-o json`, `-q` oder MCP führt er nichts aus und gibt `steps pending: rdc job wait <id>` auf stderr aus.
- Ein Schritt, der nach dem Ende seines Befehls läuft, tut nichts, wenn sich das, wofür er gedacht war, inzwischen geändert hat. Bevor er etwas endgültig löscht, fragt er einen Menschen an einem Terminal; wenn kein Mensch antworten kann, löscht er es nicht und nennt den auszuführenden Befehl.
- Während Schritte warten, läuft der Dienst weiter, aber DNS-Namen, die Zertifikatssynchronisierung, die URL-Liste nach `repo up`, Backup-Zeitpläne eines Forks, einer Migration oder Wiederherstellung und der Basiseintrag für den nächsten Push verzögern sich. `rdc job list` zeigt `steps pending`.

## Sich überlappende Jobs

Ein Start, der sich mit einem aktiven Job auf demselben Repository oder derselben Maschine überlappt, gibt eine Warnung mit dem Befehl aus, der sich daran anhängt. Lehnt die Überlappungsrichtlinie den Start ab, endet der Befehl mit 15 (`BUSY`), und die Ablehnung listet die sich überlappenden Jobs auf.

## Befehle, die keine Jobs sind

Interaktive Befehle (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), clientseitige Übertragungen (`repo sync upload`, `download` und `status`, `backup upload` und `download`), die `job`-Befehle, `serve`, `cluster kubeconfig` und `machine access push` laufen nicht als Jobs. Die lokalen OpenTofu-Abschnitte von `machine provision` und `deprovision` laufen auf dem Client. Jeder andere Befehl der Maschinenebene ist ein Job.

## Aufbewahrung

| Job | Aufbewahrt für |
|---|---|
| Beendeter schreibgeschützter Job | 1 Stunde |
| Jeder andere beendete Job | 7 Tage |
| Job mit einem nicht übernommenen Schritt | 7 Tage |
| Laufender Job | Nie eingesammelt |

Der Spool hält höchstens 2000 beendete Jobs und 256 MiB, die ältesten zuerst, wobei Jobs mit nicht übernommenen Schritten übersprungen werden. Das Einsammeln läuft beim Start eines Jobs, höchstens einmal pro Stunde.

## Verwandte Themen

- [Proxy & Executor](/de/docs/proxy-and-executor)
- [Web-Konsole](/de/docs/web-console)
- [Zugriff und Maschinen-Pässe](/de/docs/proxy-and-executor-access)
