---
title: "Java4Shell: Die CPU war betroffen, der Server hatte kein Java. Erst die Gefährdung prüfen, dann patchen."
description: "CVE-2026-114938 braucht eine AVX-512-VBMI-CPU und ein betroffenes JDK. Die Prüfung jeder Voraussetzung machte aus einem nächtlichen Notfall eine reine Lesekontrolle, ohne etwas zu patchen und ohne etwas zu forken."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: de
audience: "Teams, die Container auf ihren eigenen Servern betreiben und kritische CVEs unter Zeitdruck bewerten"
readerProblem: "Eine kritische Sicherheitsmeldung, bei der die erste Voraussetzung zutrifft, sieht wie ein Notfall aus, und nachts alles zu patchen, birgt ein eigenes Risiko."
benefit: "Prüfen Sie jede Voraussetzung, bevor Sie etwas ändern. So patcht ein Team, was tatsächlich gefährdet ist, und lässt den Rest in Ruhe."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Kurzfassung.** Wenn eine kritische CVE erscheint, entscheidet oft die erste zutreffende Voraussetzung über die Antwort, und am Ende patcht ein Team mitten in der Nacht. Bei Java4Shell erfüllte die CPU unseres Servers die Voraussetzung, aber eine Prüfung aller 43 laufenden Container fand überhaupt kein Java. Die richtige Reaktion war daher, nichts an der Produktion zu ändern.
>
> - Die CPU-Prüfung ergab **gefährdet**.
> - Die Laufzeitprüfung fand **0 Java-Laufzeitumgebungen in 43 Containern**, bestätigt durch eine Kontrollprüfung, die fand, was sie finden sollte.
> - Da auf dem Server nichts verwundbar war, gab es **nichts zu patchen und nichts zu forken**.

## Das Problem

Am 17. November veröffentlichten Forscher **Java4Shell** (CVE-2026-114938), und Oracle und OpenJDK lieferten am selben Tag Korrekturen aus. Der Fehler ist ein Heap-Schreibzugriff außerhalb der Grenzen im JIT-kompilierten Base64-Decoder von OpenJDK. Ein entfernter Angreifer ohne Konto kann ihn in Speicherkorruption verwandeln und in der passenden Anwendung in Codeausführung.

Die Details, auf die es bei der Bewertung ankommt:

- **Betroffen:** OpenJDK 17.0.6 und neuer, 21, 25 und 27, jeweils vor den Fix-Builds. Standard-Java 8 und Java 11 sind nicht betroffen.
- **Behoben:** 17.0.21.1, 21.0.13.1, 25.0.5.1 und 27.0.1.1. Eine Laufzeitumgebung, die `17.0.21` ohne das `.1` meldet, ist weiterhin verwundbar.
- **Voraussetzungen:** eine x86-64-CPU mit AVX-512 VBMI, ein JIT, der den Decoder bereits kompiliert hat, und ein Anwendungspfad, der Base64 aus nicht vertrauenswürdigen Eingaben dekodiert. ARM ist nicht betroffen.
- **Bewertung:** 9,2 nach CVSS 4.0. Ein Proof of Concept ist öffentlich.
- **Abhilfe:** die JVM mit `-XX:-UseBASE64Intrinsics` starten.

Eine Hardware-Voraussetzung lässt sich am leichtesten prüfen, und es ist am verlockendsten, dort aufzuhören. Erfüllt die CPU sie, lautet der erste Impuls „heute Nacht alles mit Java patchen“, und ein überstürztes nächtliches Upgrade ist ein Risiko für sich.

## Was sich ändert

- **Jede Voraussetzung wird geprüft.** Die Kette bricht am ersten Glied, das nicht zutrifft, nicht am ersten, das zutrifft.
- **Ein leeres Ergebnis bekommt eine Kontrolle.** Einer Prüfung, die nichts findet, wird erst vertraut, wenn dieselbe Prüfung etwas findet, das sie finden sollte.
- **Die Produktion ändert sich nur, wenn etwas gefährdet ist.** Fehlt die verwundbare Komponente, bleibt die Arbeit rein lesend. Ein Fork ist der Sicherheitsschritt vor einer Änderung; ohne Änderung gibt es nichts zu forken.

## So sieht es aus

![Die drei Voraussetzungen: Die CPU qualifiziert sich, der JDK-Check schlägt fehl, also wird der Eingabepfad nie erreicht](/img/blog-java4shell-preconditions.svg)

### 1. Erfüllt die CPU die Voraussetzung?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

Alle vier Flags. Nach dieser Prüfung allein sah der Server gefährdet aus.

### 2. Gibt es überhaupt Java zum Patchen?

Das zweite Glied ist ein betroffenes JDK. Die Container jedes Repositorys wurden abgefragt, ein Repository nach dem anderen über `rdc term connect <repo>`:

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

Die Suche nach `libjvm.so` findet auch JVMs, die in einem Anwendungsordner mitgeliefert werden und nicht im `PATH` liegen, so wie manche Produkte ihr JDK ausliefern. Das Ergebnis war in allen 43 laufenden Containern leer. Auch der Host hatte kein Java, und gestoppte Repositories enthielten keine Java-Images.

### 3. Das leere Ergebnis belegen

Dieselbe Schleife lief noch einmal und suchte nach `python3`, das bekanntermaßen in einigen Containern vorhanden war. Sie fand Python überall dort, wo sie es finden sollte. Die Prüfung funktioniert; der Server hatte schlicht kein Java.

### 4. Für Teams, die Java betreiben: gepinnte gegen gleitende Tags

![Gepinnt gegen Floating: Das gepinnte Elasticsearch-Image behielt ein JDK von 2023, die Floating Tags wurden mit dem Fix neu gebaut](/img/blog-java4shell-pinned-vs-floating.svg)

Öffentliche Images zeigen, warum der Tag zählt. Drei Tage nach dem Fix waren Images mit gleitenden Major-Tags (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) mit gepatchten JDKs neu gebaut. Ein exakter Pin wie `elasticsearch:8.11.0` trägt immer noch das JDK 21.0.1, mit dem er im November 2023 gebaut wurde, und kein Rebuild dieses Tags wird daran etwas ändern.

Exakte Pins bleiben richtig für Anwendungen, die ein Team bewusst aktualisiert, weil sie die laufende Version sichtbar machen. Die Regel braucht aber eine zweite Hälfte: Jeder Pin braucht einen Alarm, der meldet, wenn er zurückfällt.

Solange es für ein gepinntes Produkt kein korrigiertes Release gibt, ist das JVM-Flag die offizielle Abhilfe. Bei Elasticsearch ist es ein zusätzliches Wort in `ES_JAVA_OPTS`:

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![Was das Flag ändert: Der JIT behält den einfachen Java-Decoder statt des AVX-512-Intrinsic](/img/blog-java4shell-intrinsic-flag.svg)

Ein Flag in einer Compose-Datei ist eine Behauptung, bis die laufende JVM es bestätigt. Ein mit diesen Optionen gestarteter Knoten führte das Flag unter seinen JVM-Argumenten auf:

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Belege

Gemessen auf unserem eigenen Produktionsserver am 20. November:

| Prüfung | Ergebnis |
|---|---|
| Vom Fehler benötigte CPU-Flags | 4 von 4 vorhanden |
| Geprüfte laufende Container | 43 |
| Gefundene Java-Laufzeitumgebungen | 0 |
| Kontrollprüfung auf `python3` | Wie erwartet gefunden |
| Änderungen an der Produktion | Keine |

Die Arbeit wurde von einem KI-Agenten (Claude Code) über `rdc` erledigt, mit einem Zugang, den der Betreiber vor Beginn der Sitzung erteilt hatte. Jeder Schritt auf dem Server war ein Lesezugriff.

## Grenzen

- **Dieser Server hatte kein Java, andere schon.** Das Ergebnis gilt für den geprüften Server. Ein Team mit Java-Workloads braucht den Patch oder das Abhilfe-Flag.
- **Eine Prüfung sieht nur, wonach sie sucht.** Die Prüfungen oben decken `java` im `PATH` und mitgelieferte `libjvm.so`-Dateien ab. Eine Laufzeitumgebung unter anderem Namen braucht eine eigene Suche.
- **Die Abhilfe ist vorübergehend.** Entfernen Sie das Flag, sobald das korrigierte Release des Herstellers ausgerollt ist.
- **Die Alternative `-XX:UseAVX=2` greift weiter.** Sie schaltet jede AVX-512-Beschleunigung ab, und eine ARM-JVM startet damit gar nicht. Deshalb ist das engere Flag die bessere Voreinstellung.

## Nächster Schritt

Rediacc führt diese Art von Gefährdungsprüfung pro Team und pro Repository durch; der [Leitfaden zu Sicherheitsmeldungen](/de/docs/security-advisories) zeigt, wie ein Fall von der Meldung zum Urteil gelangt.
