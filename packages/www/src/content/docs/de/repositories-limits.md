---
title: "Ressourcenlimits von Repositories"
description: "Arbeitsspeicher, CPU, Platten-E/A und Prozessanzahl eines Repositorys begrenzen und ihm ein RAM-Volume geben."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: de
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Ressourcenlimits von Repositories

Ein Repository hat standardmäßig kein Limit für Arbeitsspeicher, CPU oder E/A, sodass ein ausgelastetes Repository dem Host und jedem anderen Repository darauf Ressourcen wegnehmen kann. Ein Limit begrenzt das Repository als Ganzes: seine Container, sein Rediaccfile mit `up()` und `down()` und sein RAM-Volume.

## Limits setzen

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Bedeutung |
|---|---|
| `--memory-max` | Obergrenze für den Arbeitsspeicher (`10G`). An der Grenze wird einer der Container des Repositorys per OOM beendet und nichts außerhalb des Repositorys |
| `--memory-high` | Drosselpunkt unterhalb der Obergrenze, ab dem Speicher stärker zurückgefordert wird |
| `--cpu-max` | CPU-Obergrenze in Kernen (`4`, `2.5`) oder als Prozentsatz (`250%`) |
| `--io-max` | Obergrenze für die Platte: eine beliebige Teilmenge von `rbps=`, `wbps=` (Bytes pro Sekunde), `riops=`, `wiops=` (Operationen pro Sekunde) |
| `--pids-max` | Obergrenze für Prozesse |
| `--ram-volume` | Größe des RAM-Volumes (siehe unten) |
| `--clear-limits` | Jedes Limit und das RAM-Volume entfernen |
| `--force` | Eine Speicher-Obergrenze unterhalb der aktuellen Nutzung des Repositorys erlauben |

- Der Wert `max` entfernt ein einzelnes Limit, zum Beispiel `--memory-max max` oder `--io-max wbps=max`.
- Eine Änderung gilt ohne Neustart für das laufende Repository.
- Wird die Obergrenze erreicht, wird nur der Container beendet, der den größten Prozess hält. Die anderen Container und alle anderen Repositories laufen weiter.
- `rdc machine status` zeigt die Speichernutzung gegenüber der Obergrenze, OOM-Kills und das RAM-Volume und nennt jedes Repository ohne Speicher-Obergrenze.

## Wer Limits ändern darf

Die Container, das Rediaccfile und die Terminalsitzungen des Repositorys können seine Limits weder lesen noch ändern. Ein KI-Agent, der die Limits eines Grand-Repositorys ändert, braucht `REDIACC_ALLOW_GRAND_REPO`, wie bei einer Pfad-Freigabe. Ein Fork braucht nichts.

Ein Fork erbt die Limits und das RAM-Volume seines Originals, sodass ein Fork eines begrenzten Repositorys nie unbegrenzt läuft.

## RAM-Volume

`--ram-volume 8G` gibt dem Repository eine RAM-Disk unter `.ram` in seinem Mount. Container binden einen Pfad darin wie jeden Repository-Pfad ein, zum Beispiel `./.ram/data:/var/lib/data`.

Seine Seiten zählen auf die Speicher-Obergrenze, die daher mindestens 1 GB über der Volume-Größe bleiben muss. `--memory-max 10G --ram-volume 8G` wird akzeptiert, und `--memory-max 8G --ram-volume 8G` wird abgelehnt.

| Ereignis | Was verloren geht |
|---|---|
| `repo down --unmount`, geplanter Neustart | Alles, was `down()` nicht sichert |
| Absturz, Stromausfall, ungeplanter Neustart | Alles seit dem letzten `down()` |
| Backup oder Fork | Das Volume ist nicht Teil des Images. Das `up()` eines Forks stellt aus der letzten Sicherung des Originals wieder her |

Solange das Volume eingebunden ist, erhalten `up()` und `down()` `REDIACC_RAM_DIR`. Das Muster: Stellen Sie in `up()` gesicherte Daten nur dann nach `$REDIACC_RAM_DIR` wieder her, wenn `$REDIACC_RAM_DIR/.restored` fehlt, und legen Sie dann diese Markierung an. Stoppen Sie in `down()` die Dienste und kopieren Sie dann die Daten in ein Sicherungsverzeichnis im Repository.

## Egress eines Forks

`--egress <policy>` legt fest, was ein Fork im Netzwerk erreichen darf: `none`, `registry`, `open` oder eine durch Kommas getrennte Host-Liste. Die Images eines Forks lädt sein eigener Docker-Daemon aus bekannten Container-Registries, unter jeder Richtlinie außer `none`. `--egress-shells bound|exempt` wählt, ob Terminal- und VS-Code-Shells dieser Richtlinie folgen.

Ein Fork, dem niemand eine Richtlinie gegeben hat, hat `registry`: Der Fork selbst erreicht nichts außerhalb, und nur sein Docker-Daemon lädt Images. Soll sich der Fork nach außen verbinden dürfen, nennen Sie die Adressen, die er braucht: `rdc repo policy set orders:test --egress api.example.com`. Ein Programm im Fork, das selbst eine Registry anfragt, braucht dort auch den Host dieser Registry. Ein Fork kann weiterhin Namen über die Nameserver seiner Maschine auflösen, und er kann mit einem Token die Metriken der Maschine lesen. `--egress none` beendet auch die Namensauflösung.

Ein Fork enthält die echten Daten und Passwörter der App, deshalb ist es wichtig, wer sein Netzwerk öffnen darf:

| Was | Ein Mensch am Terminal | Ein KI-Agent, ein Skript |
|---|---|---|
| Einzelne Namen und einzelne Adressen für die Container | Ja | Ja, bis zu 16, außer ein Mensch hat `none` festgelegt |
| Das ganze Internet (`open`) oder ein Bereich wie `10.0.0.0/8` | Ja | Nein |
| Das Internet für sein eigenes Terminal (`--egress-shells exempt`) | Ja | Ja |
| Mailer, Zeitpläne und Worker laufen lassen (`--workers run`) | Ja | Nein |
| Das Netzwerk schließen, die Worker zurückhalten | Ja | Ja |

Ein Agent kann auch die Adresse eines echten Mail-Dienstes nennen. `rdc repo policy get orders:test` und `rdc machine status <machine>` zeigen, wer welche Adresse wann genannt hat.

Ein Name muss der Name eines einzelnen Hosts sein: `com`, `github.io` oder `127.1` werden bei einem Agenten abgelehnt. Ein Name, den ein Agent angegeben hat, öffnet höchstens 32 öffentliche Adressen und wird alle paar Minuten neu aufgelöst. Die Richtlinie arbeitet nach Adressen. Ein Name hinter einem gemeinsamen Frontend, etwa einem CDN, öffnet auch die anderen Websites dort.

Ein Fork erreicht auch den Rest seiner eigenen Maschine nicht: kein anderes Repository, nicht den Router, keinen Mailserver des Hosts. Eine App, die ihren eigenen öffentlichen Namen aufruft, zum Beispiel eine Anmeldeseite unter `auth-test.example.com`, braucht diesen Namen in der Richtlinie. Führt der Name zu dieser Maschine und hat ihn ein Agent angegeben, öffnen sich nur die Ports 80 und 443. Eine Maschine hinter einem eigenen Router (NAT) kennt ihre öffentliche Adresse nicht, daher öffnet sich dort jeder Port dieser Adresse. Der Fork kann dann alles nutzen, was irgendeine App auf dieser Maschine öffentlich im Web anbietet, die echte App eingeschlossen.

Die Richtlinie gilt für die Container. Das Terminal des Forks hat eine eigene Einstellung: `--egress-shells bound`, der Standard, hält es unter derselben Richtlinie. Belassen Sie es dabei, wenn ein KI-Agent im Fork arbeitet.

Ein Container in einem Fork nutzt `--network host` oder `none`. Andere Docker-Netzwerke werden abgelehnt, solange sein Netzwerk eingeschränkt ist.

## Worker eines Forks

Ein Fork hält die Dienste zurück, die E-Mails senden, Zeitpläne ausführen oder eine Warteschlange abarbeiten. `renet compose up` lässt sie aus, und Docker lehnt jeden anderen Start eines solchen Dienstes ab. Braucht ein `up()` einen davon, zum Beispiel mit `renet compose exec worker`, schlägt es fehl und nennt den Dienst. Ein eigener Befehl läuft trotzdem im Image eines Workers, etwa eine Migration: `renet compose run worker bin/migrate`. Ein Dienst wird auf zwei Arten erkannt:

- Er hat das Label `rediacc.park`.
- Sein Name enthält eines davon als ganzes Wort: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Eine Mehrzahl oder eine Zahl hinter dem Wort zählt auch, wie bei `mail-worker-2` oder `webhooks`. Ebenso `mail`, gefolgt von einem weiteren Wort, wie bei `mail-sender`. Ein Teil eines Wortes zählt nicht: `micronaut` läuft weiter.

Ein Dienst, der nicht erkannt wird, wird nicht zurückgehalten, auch wenn er selbst E-Mails sendet. Geben Sie ihm das Label `rediacc.park`, um ihn zu benennen. Umgekehrt braucht ein Dienst, der nur den Namen eines Workers trägt, etwa ein Message-Broker namens `queue`, das Label `rediacc.park: none`, um zu starten.

`rdc repo policy set orders:test --workers run` lässt sie in diesem einen Fork ab seinem nächsten Start laufen, und `--workers held` hält sie wieder zurück. Sein Netzwerk bleibt so, wie seine Richtlinie es vorgibt, sodass ein Mailer, der unter `registry` läuft, weiterhin keinen Mailserver erreicht. Nur ein Mensch am Terminal kann `run` anordnen. Der Befehl lehnt einen KI-Agenten, ein Skript und `--yes` ab.

Auf einem Kubernetes-Cluster setzt der nächste Start die CronJobs und Worker fort, die Rediacc gestoppt hatte. Ein CronJob, den jemand anderes ausgesetzt hat, bleibt ausgesetzt, und der Befehl nennt ihn. Die Netzwerkrichtlinie eines Forks gilt nicht für einen Cluster: `--egress` hat keine Wirkung auf dessen Pods.

| Was mit dem Fork passiert | Seine Netzwerkrichtlinie und seine Worker |
|---|---|
| Erneut geforkt oder auf eine andere Maschine gepusht | Die neue Kopie startet mit `registry` und `held` |
| Mit `rdc repo migrate` verschoben | Beides zieht mit. Ordnet kein Mensch den Umzug an, bleiben die Worker zurückgehalten, und ein offenes Netzwerk zieht nicht mit. Hat ein Mensch eines von beidem auf jeder der zwei Maschinen festgelegt, gilt die engere Einstellung |
| Promotet | Die App ist ein Original und lässt ihre Worker laufen. Ihre alten Daten werden zu einem Fork mit `registry` und `held` |

## Forks, die mit einer älteren Version erstellt wurden

Ein Fork, der mit einer älteren Version erstellt wurde, hat noch keine Richtlinie, und vielleicht arbeitet jemand jeden Tag damit. Wird eine Maschine aktualisiert, wird jeder Fork einmal geprüft:

| Der Fork in diesem Moment | Was passiert |
|---|---|
| Er läuft | Er bleibt, wie er ist: offen, mit seinen Workern |
| Ein Absturz oder ein Neustart hat ihn gestoppt, und er hat Autostart | Dasselbe |
| Er ist heruntergefahren | Er bekommt bei seinem nächsten Start `registry` und `held`, und dieser Start sagt, dass er vorher offen war |
| Er ist heruntergefahren, und seine eigene Lizenz oder sein Eintrag auf der Maschine sagt, dass er eine App ist | Nichts, außer sein Image zeigt, dass er von der App kopiert wurde. `rdc` nennt ihn und fragt bei seinem nächsten Start an einem Terminal |

Eine Maschine, die neu startet, prüft nichts. Ein Fork, der von selbst startet, läuft wie bisher, bis `rdc` wieder mit dieser Maschine arbeitet.

Bis ein Mensch über einen solchen Fork entscheidet, nennen ihn `rdc machine status` und `rdc repo list`. Entscheiden Sie einmal darüber:

- `rdc repo policy set orders:test --egress open --workers run` lässt ihn offen.
- `rdc repo policy set orders:test --egress registry --workers held` schottet ihn ab.

## Fork oder wiederhergestellte App

Ein mit `rdc repo fork` erstelltes Repository ist als Fork bekannt. Ein Backup sieht gleich aus, egal ob daraus eine Kopie oder die App selbst wird. Eine Kopie startet eingeschränkt, wie ein Fork, und aus dem Backup eines Forks wird immer eine Kopie. Beim Backup einer App prüft `rdc backup restore` zuerst, ob die App noch auf ihrer Maschine ist:

| Die App ist | Am Terminal | In einem Skript |
|---|---|---|
| Noch auf ihrer Maschine | Nachfrage. Enter bedeutet eine Kopie | Eine Kopie, damit nichts seine E-Mails doppelt sendet |
| Nicht mehr darauf | Nachfrage. Enter bedeutet die App selbst | Die App selbst |
| Auf einer Maschine, die nicht antwortet | Nachfrage. Enter bedeutet die App selbst | Die App selbst, mit einer Warnung |

`--lineage fork` oder `--lineage original` legt es vorab fest. Antwortet die Maschine nicht, fragt die Web-Konsole nach dieser Wahl, und ein KI-Agent wird abgelehnt. Ein KI-Agent kann nur `fork` angeben. Die App selbst startet mit offenem Netzwerk und mit all ihren Workern.

Ein Repository, das früher in einen Tag einer bestehenden App wiederhergestellt oder hochgeladen wurde, etwa `orders:old`, kann beides sein. Bis jemand sagt, was es ist, behält es sein Netzwerk und seine Worker, und jeder Start gibt eine Warnung aus. Sagen Sie es einmal:

- `rdc repo policy set orders:old --lineage original` für eine echte App.
- `rdc repo policy set orders:old --lineage fork` für eine Kopie.

Nur ein Mensch am Terminal kann es sagen. Der Befehl lehnt einen KI-Agenten, ein Skript und `--yes` ab und ändert dann nichts. Wird es als Kopie bezeichnet, dürfen KI-Agenten es außerdem wie jeden anderen Fork ändern oder löschen, daher fragt der Befehl vorher nach.

Vorher kann ein Mensch auch sein Netzwerk mit `--egress` einschränken. Was für einen Fork festgelegt wurde, bleibt in Kraft, wenn eine Maschine ihren Eintrag dazu verliert: Ein Fork, der seine Worker zurückgehalten hat, hält sie weiterhin zurück.

`rdc machine status <machine>` zeigt die Richtlinie jedes Forks, ob seine Worker laufen, und wer das wann festgelegt hat. Der Befehl nennt jedes Repository, das noch auf eine Antwort wartet. Diese Regeln gelten für das, was über `rdc` angeordnet wird. Wer auf der Maschine root ist, ist nicht an sie gebunden. Root-Zugriff gehört daher nur Personen, die darüber entscheiden dürfen.

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Speicher und Dimensionierung](/de/docs/repositories-storage)
- [Dienste](/de/docs/services)
