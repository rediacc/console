---
title: "Netzwerkregeln"
description: "Loopback-Adressen, Dienstnamen, Routen, Portweiterleitung und Speicher in einem Rediacc-Repository."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: de
sourceHash: "a5bf5037c6c87a83"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Netzwerkregeln

Jedes Repository hat einen eigenen Docker-Daemon und einen eigenen Block von Loopback-Adressen, und jeder Dienst erhält daraus eine Adresse. Diese Regeln beschreiben, wie Dienste einander finden, wie Datenverkehr sie von außen erreicht und wo ihre Daten liegen.

## Adressen und Isolation

- **Eine Adresse pro Dienst.** Dienste binden an `0.0.0.0` oder `localhost`, und der Kernel leitet das Binden auf die eigene Adresse des Dienstes um. Das Binden an `${SERVICE_IP}` funktioniert weiterhin, ist aber nicht nötig.
- **Healthchecks** dürfen `localhost` oder `${SERVICE_IP}` nutzen.
- **Portkonflikte zwischen Repositories können nicht auftreten.**
- **Repositories können einander nicht erreichen.** Der Kernel blockiert Verbindungen zu Adressen außerhalb des eigenen Bereichs des Repositorys. Die einzige Ausnahme ist ein Fork, dessen Verbindungen in den Bereich seines Originals auf die eigenen Dienste des Forks umgeleitet werden, sodass er seine eigene Kopie der Daten liest und nie die des Originals.
- **Ein einfaches `docker run` hat kein Netzwerk.** Der Daemon des Repositorys deaktiviert Bridge-Netzwerke, sodass ein von Hand gestarteter Container nur Loopback hat. Nutzen Sie `renet compose` oder übergeben Sie `--network host` an einen einmaligen Container.

## Dienstnamen

Dienste verbinden sich über den Compose-Dienstnamen miteinander, etwa `db` oder `redis`. Jeder Name wird innerhalb des Repositorys zur richtigen Adresse aufgelöst. Die eigenen DNS-Namen von Docker funktionieren im Host-Netzwerk nicht.

Speichern Sie `${DB_IP}` oder rohe Adressen nicht in Dateien oder Datenbanken. Ein Fork leitet die Adressen seines Originals um, aber nur eine Generation: Ein Fork eines Forks hält weiterhin Adressen, die ins Leere führen. Namen werden immer richtig aufgelöst.

## Routen

Der Compose-Dienstname ist der erste Teil der Routen-URL.

| Repository | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Forks verwenden das Wildcard-Zertifikat des Originals wieder, sie brauchen also kein neues Zertifikat. Eigene Domains nutzen Traefik-Labels und gehören zum Original-Repository, sind also nicht Fork-tauglich. Domain und TLS richten Sie unter [Einrichtung des öffentlichen Datenverkehrs](/de/docs/setup-infrastructure) ein.

Leiten Sie Nicht-HTTP-Ports mit Labels weiter:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Speicher

- Alles, was Docker speichert, einschließlich Images, benannter Volumes und Container-Schichten, liegt im verschlüsselten Repository. Es wird zusammen mit dem Repository gesichert und geforkt.
- Bind-Mounts unter `${REDIACC_WORKING_DIR}` werden der Übersichtlichkeit halber empfohlen. Benannte Volumes sind ebenfalls sicher.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snapshots erfassen das gesamte Repository, einschließlich der per Bind-Mount eingebundenen Daten.
- Der Datastore ist ein Pool fester Größe. `rdc machine status <machine> --system` zeigt den freien Platz, und `rdc datastore resize` vergrößert ihn. Siehe [Datastores](/de/docs/setup-datastore).

## Verwandte Themen

- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
- [Netzwerk](/de/docs/networking)
- [Dienste](/de/docs/services)
