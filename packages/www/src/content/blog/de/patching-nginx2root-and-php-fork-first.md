---
title: "nginx2root und die PHP-RCEs: Ein Produktionsserver an einem Abend gepatcht, zuerst auf dem Fork"
description: "Zwei kritische Sicherheits-Releases in zwei Tagen. Von 43 Containern waren 6 wirklich exponiert. Das riskante Upgrade wurde auf einer Kopie mit echten Daten geprobt, und die Produktion war noch am selben Abend gepatcht."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: de
audience: "Teams, die ihre eigenen Web-Apps betreiben und schnell patchen müssen, wenn eine kritische CVE erscheint"
readerProblem: "Eine kritische Sicherheitsmeldung macht jeden Container zum Notfall, und das riskanteste Upgrade muss an Daten getestet werden, die auf keinen Fall kaputtgehen dürfen."
benefit: "Patchen Sie zuerst die wirklich exponierten Container, und proben Sie das riskante Upgrade an einer vollständigen Kopie der Produktion, bevor sich die Produktion ändert."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
sourceHash: "36e9d58066f15650"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Kurzfassung.** Als nginx und PHP in derselben Woche kritische Korrekturen veröffentlichten, stand ein Team mit eigenen Web-Apps vor einer Liste von 43 Containern und hatte einen Abend Zeit. Die Trennung von verwundbar und exponiert schrumpfte den Notfall auf 6 Container, das riskanteste Upgrade wurde zuerst an einer vollständigen Kopie der Produktion geprobt, und noch in derselben Nacht war alles ohne Datenverlust gepatcht.
>
> - **43 Container** in Minuten geprüft, indem jeder einzelne gefragt wurde, was er ausführt.
> - **13** liefen mit einer alten Version. Nur **6** waren für einen Angreifer erreichbar.
> - Das riskanteste Upgrade, Datenbankmigrationen über acht Releases, lief zuerst auf einer **Kopie mit echten Daten**.
> - Eine Festplatte, die mitten im Download voll lief, wurde im laufenden Betrieb in **3,9 Sekunden** vergrößert, während die App weiter bediente.

## Das Problem

Am 18. November veröffentlichte nginx Korrekturen für **nginx2root** (CVE-2026-123007 und vier verwandte Fehler, die Remote Code Execution ermöglichen). Der Hauptfehler steckt in der HTTP/2-Flusskontrolle, hat eine Bewertung von 9,2 nach CVSS 4.0 und betrifft nginx von 1.9.5 bis 1.31.8 mit aktiviertem HTTP/2. Die anderen brauchen HTTP/3 hinter einem Proxy, den Mail-Proxy oder den Resolver in Verbindung mit `mirror`. Ein öffentlicher Proof of Concept erschien noch am selben Tag.

Am 19. November veröffentlichte PHP die Versionen 8.5.13, 8.4.28, 8.3.37 und 8.2.36. Die schwersten Fehler, im Session-Handling und im Zeitzonen-Cache, können in Codeausführung enden. Eine zweite Gruppe betrifft nur PHP-FPM.

Zwei Sicherheitsmeldungen in zwei Tagen auf einem Server mit vielen Apps sind eine bekannte Falle. Jeder Container mit nginx oder PHP sieht wie ein Notfall aus, und ausgerechnet für das riskanteste Upgrade bleibt die wenigste Zeit zum Testen.

## Was sich ändert

- **Bewertung nach Exposition, nicht nach Version.** Verwundbar heißt, der Code hat den Fehler. Exponiert heißt, ein Angreifer kann ihn erreichen. Nur exponierte Container sind die Arbeit für heute Nacht.
- **Eine Probe mit echten Daten.** Ein Fork ist eine vollständige Kopie einer App samt Daten, in Sekunden erstellt und von der Produktion isoliert. Ein riskantes Upgrade läuft zuerst dort; die Produktion sieht nur Schritte, die bereits funktioniert haben.
- **Ein Rückkehrpunkt vor jeder Änderung.** Ein Fork, der kurz vor dem Upgrade entsteht, ist der Weg zurück, falls das Upgrade schiefgeht.

## So sieht es aus

### 1. Jeden Container fragen, was er ausführt

Image-Tags verraten nicht, welches PHP darin steckt, und ein Distributionspaket kann vor und nach einer Sicherheitskorrektur dieselbe nginx-Version melden. Deshalb wurde jeder laufende Container direkt gefragt, ein Repository nach dem anderen:

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Triage-Trichter: 43 Container, 13 mit nginx oder PHP, 13 mit alter Version, 6 exponiert](/img/blog-cve-triage-funnel.svg)

13 Container enthielten nginx oder PHP, und alle 13 waren älter als die Korrektur. Das sah nach 13 Notfällen aus.

### 2. Verwundbar von exponiert trennen

![Traffic-Pfad: Besucher nutzen HTTPS und HTTP/2 zum Reverse Proxy, der einfaches HTTP/1.1 an jede App weiterleitet](/img/blog-cve-traffic-path.svg)

Der Reverse Proxy vor den Apps terminiert TLS und HTTP/2 und spricht mit jeder App über einfaches HTTP/1.1. Die nginx-Konfigurationen in den Apps hatten kein HTTP/2, kein HTTP/3, kein `mirror` und keinen Mail-Proxy, daher hatte nginx2root keinen Weg hinein. Diese Container wanderten in „diese Woche patchen“.

Die PHP-Fehler reisen in ganz gewöhnlichen Web-Anfragen mit. Drei öffentliche Web-Apps liefen mit PHP als Apache-Modul, waren aus dem Internet erreichbar und lagen ein Patch-Release zurück. Ihre 6 Container kamen zuerst dran. Da keine davon PHP-FPM nutzte, spielten die reinen FPM-Fehler keine Rolle.

### 3. Die offizielle Korrektur finden

Artikel im Netz waren sich uneinig, welche Images bereits korrigiert waren. Die Registry klärt das: Offizielle PHP-basierte Images halten `PHP_VERSION` in ihrer Image-Konfiguration fest, und die lässt sich lesen, ohne das Image herunterzuladen. Bei einer Korrektur, die als Distributionspaket ausgeliefert wird, ist der Paket-Build im Image die einzige verlässliche Antwort (`dpkg-query -W nginx`), weil sich der Versionsstring nicht ändert.

### 4. Das riskante Upgrade auf einem Fork proben

Die kleinen Patch-Releases waren risikoarm. Eine App, das `accounting`-System, brauchte einen Sprung über acht Releases mit Datenbankmigrationen auf echten Finanzdaten. Diese App bekam eine Probe:

![Fork-first-Rollout: Rückkehrpunkt, Test-Fork, Upgrade und Prüfung, dann Produktion](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Vor dem Start des Forks wurden Scheduler und Job-Queues in der Compose-Datei abgeschaltet, damit eine Kopie echter Daten keine echten E-Mails an echte Kunden verschicken konnte. Dann lief auf dem Fork das komplette Upgrade: Die Migrationen liefen sauber durch, der Health-Endpunkt antwortete, und die Login-Seite lud unter der eigenen URL des Forks. Außerdem stellte sich heraus, dass das neue Image das gepatchte nginx-Paket enthielt, die eine Frage, die die Release Notes nicht beantworten konnten.

Hätte das Image noch das alte Paket enthalten, war der Plan, den Fork zu löschen und auf den nächsten Build zu warten. Die Produktion wäre nie für ein Upgrade neu gestartet worden, das nichts behebt.

### 5. Produktion, eine App nach der anderen

Jede App folgte derselben Routine: einen Fork als Rückkehrpunkt anlegen, den exakten korrigierten Tag pinnen, pullen, mit `rdc repo up <app> -y` ausrollen, den eigenen Upgrade-Schritt der App ausführen und dann von innen (Versionen, Migrationen) und von außen (die öffentliche URL) prüfen.

Als ein Image-Download mit `no space left on device` fehlschlug, wurde das Repository vergrößert, während die App weiter bediente:

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Belege

Gemessen auf unserem eigenen Produktionsserver am 20. November:

| Messgröße | Ergebnis |
|---|---|
| Geprüfte Container | 43 |
| Mit altem nginx oder PHP | 13 |
| Tatsächlich exponiert | 6 |
| An diesem Abend gepatchte Apps | 4 |
| Zeit, bis die Container jeder App wieder liefen | 6 bis 66 s |
| Vergrößerung eines Repositorys im laufenden Betrieb, 8 GB auf 12 GB | 3,9 s |
| Laufende Container ohne fehlschlagenden Health-Check danach | 43 von 43 |

Der gesamte Ablauf, vom Lesen der Sicherheitsmeldungen bis zur letzten Prüfung, wurde von einem KI-Agenten (Claude Code) über `rdc` erledigt, mit einem Produktionszugang, den der Betreiber vor Beginn der Sitzung erteilt hatte. Der Agent experimentierte auf Kopien; die Produktion sah nur Schritte, die bereits funktioniert hatten.

## Grenzen

- **Die Rückkehrpunkte wurden nie getestet.** Jedes Upgrade hat funktioniert, daher wurden die vor jeder Änderung angelegten Forks nie wiederhergestellt. Ein Rollback, der nie geprobt wurde, ist ein Plan, keine Garantie.
- **Kopien laufender Apps sind absturzkonsistent.** Ein Fork, der bei laufender App entsteht, hält denselben Zustand fest wie nach einem Stromausfall. Datenbanken erholen sich davon, aber ein vorheriges sauberes Herunterfahren ergibt eine sauberere Kopie.
- **Ein Fork probt Software, nicht den Kernel.** Forks teilen sich den Kernel des Hosts, daher lässt sich ein Kernel- oder Betriebssystem-Update auf diesem Weg nicht testen.
- **Die Bewertung hängt vom Netzwerkpfad ab.** Das Urteil „nicht exponiert“ hielt, weil HTTP/2 am Proxy endete. Ein anderer Aufbau braucht eine eigene Prüfung.
- **Gleitende Tags verbergen veraltete Images.** `docker compose up -d` zieht kein Image, das schon vorhanden ist. Ein gleitender Tag kann also auf die Korrektur zeigen, während der Server das alte Image behält. Exakt gepinnte Tags machen die laufende Version sichtbar.

## Nächster Schritt

Die Fork-first-Routine beginnt mit dem [Forking-Tutorial](/de/docs/tutorial-forking): ein Fork, ein Upgrade, ein Vergleich.
