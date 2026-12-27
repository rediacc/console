---
title: "Netzwerkregeln"
description: "Dienstadressen, Dienstnamen, Routen, Portweiterleitung und Speicher in einem Rediacc-Repository."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: de
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Netzwerkregeln

Jedes Repository hat einen eigenen Docker-Daemon und einen eigenen privaten Adressbereich, und jeder Dienst erhält daraus eine Adresse. Diese Regeln beschreiben, wie Dienste einander finden, wie Datenverkehr sie von außen erreicht und wo ihre Daten liegen.

## Adressen und Isolation

- **Eine Adresse pro Dienst.** Dienste binden an `0.0.0.0` oder `localhost`, und trotzdem landet jeder auf seiner eigenen Adresse. Das Binden an `${SERVICE_IP}` funktioniert weiterhin, ist aber nicht nötig.
- **Healthchecks** dürfen `localhost` oder `${SERVICE_IP}` nutzen.
- **Portkonflikte zwischen Repositories können nicht auftreten.**
- **Repositories können einander nicht erreichen.** Verbindungen zu Adressen außerhalb des eigenen Bereichs des Repositorys werden blockiert. Auch ein Fork ist abgedeckt: Seine Verbindungen zu den Adressen seines Originals erreichen die eigenen Dienste des Forks, sodass er seine eigene Kopie der Daten liest und nie die des Originals.
- **Ein einfaches `docker run` hat kein Netzwerk.** Der Daemon des Repositorys deaktiviert Bridge-Netzwerke, sodass ein von Hand gestarteter Container keinen Netzwerkzugang hat. Nutzen Sie `renet compose` oder übergeben Sie `--network host` an einen einmaligen Container.

## Dienstnamen

Dienste verbinden sich über den Compose-Dienstnamen miteinander, etwa `db` oder `redis`. Jeder Name wird innerhalb des Repositorys zur richtigen Adresse aufgelöst. Die eigenen DNS-Namen von Docker funktionieren im Host-Netzwerk nicht.

Speichern Sie `${DB_IP}` oder rohe Adressen nicht in Dateien oder Datenbanken. Ein Fork leitet die Adressen seines Originals um, aber nur eine Generation: Ein Fork eines Forks hält weiterhin Adressen, die ins Leere führen. Namen werden immer richtig aufgelöst.

## Routen

Der Compose-Dienstname ist der erste Teil der Routen-URL.

| Repository | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Mit einem Cloudflare-Token verwenden Forks das Wildcard-Zertifikat des Originals und brauchen kein neues. Ohne Token erhält jede Adresse eines Forks [ein eigenes Zertifikat](/de/docs/networking-tls). Eigene Domains nutzen Traefik-Labels und gehören zum Original-Repository, sind also nicht Fork-tauglich. Domain und TLS richten Sie unter [Einrichtung des öffentlichen Datenverkehrs](/de/docs/setup-infrastructure) ein.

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
- Der Datastore ist ein Pool fester Größe. `rdc machine status <machine> --system` zeigt den freien Platz. Zum Vergrößern siehe [Einen Datastore vergrößern](/de/docs/setup-datastore#grow-a-datastore).

## Verwandte Themen

- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
- [Netzwerk](/de/docs/networking)
- [Dienste](/de/docs/services)
