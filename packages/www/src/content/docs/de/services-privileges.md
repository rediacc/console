---
title: "Privilegien und Capabilities"
description: "Was Rediaccfile-Funktionen tun dürfen, wie ein Operator mehr freigibt und welche Capability-Labels Container anfordern können."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: de
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Privilegien und Capabilities

`up()` und `down()` laufen als universeller Benutzer (`rediacc`), nicht als Root, in einer Sandbox, die einschränkt, wo sie lesen und schreiben können. Die Umgebung wird für die Funktion aufgebaut: die unter [Dienste](/de/docs/services) aufgeführten Variablen, die `REDIACC_SECRET_*`-Werte des Repositorys und ein minimaler `PATH`. `sudo` steht in jedem Fall nicht zur Verfügung. Eine Maschine, deren Kernel die Sandbox fehlt, lehnt `up()` und `down()` ab, statt sie uneingeschränkt auszuführen.

## Was scheitert und wie man es behebt

Braucht eine Zeile mehr als den Standard, scheitert sie mit dem Fehler der Sandbox. Das Journal und die CLI geben die passende Rediaccfile-Zeile zusammen mit dem Freigabebefehl aus.

| Ein Rediaccfile macht | Es sieht | Lösung |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | `sudo` weglassen. Der Schritt braucht entweder kein Root oder eine Freigabe |
| `chown` oder `rm -rf` eines Verzeichnisses, das einem Container gehört | `Operation not permitted` | Den Schritt in einem einmaligen Container als Root ausführen: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Schreibt `.env` oder andere Dateien im Mount | Funktioniert, die Dateien gehören dem universellen Benutzer | Keine |
| Liest einen geschützten Systempfad oder ein Blockgerät | `Permission denied` | Einen Operator um eine Pfad-Freigabe bitten |
| Liest ein Datei-Secret direkt | `Permission denied` | Compose-`secrets:` oder ein Secret im Modus env nutzen |
| `nvidia-smi` ohne Geräte-Freigabe | Das Gerät fehlt | Das Gerät freigeben, siehe [GPUs](/de/docs/gpu) |
| `sysctl -w` | `Permission denied` | Es einmal als Administrator auf der Maschine setzen |

## Mehr Zugriff freigeben

Nur ein Operator gibt Zugriff frei, von außerhalb des Repositorys:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` fügt einen Pfad hinzu, schreibgeschützt, außer `:rw` wird angegeben. Die Maschine lehnt einen Pfad ab, der ein anderes Repository, den Datastore oder die eigene Konfiguration von Rediacc erreicht.
- `--root` führt die Funktionen als Root ohne Rechteverzicht aus. Ein Cold-Backup lehnt ein solches Repository ab.
- Ein Agent kann `--root` nur geben, wenn der Operator `REDIACC_ALLOW_GRAND_REPO` vor dem Start des Agenten gesetzt hat.
- Ein Fork startet ohne Freigabe.

## Deklarieren, was ein Rediaccfile braucht

Eine Kommentarzeile nennt eine Anforderung. Sie ist nur eine Anfrage und gewährt nichts:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` vergleicht die Deklaration mit den Freigaben. Fehlt eine, wird `up()` abgelehnt, bevor eine Zeile läuft, und die Meldung gibt den genauen Freigabebefehl aus. `down()` prüft das nie, sodass ein bearbeiteter Kommentar das `repo down` eines Operators nicht blockieren kann. `machine converge` überspringt ein solches Repository als `needs_lifecycle_grant`.

## Capability-Labels

Container starten mit einem minimalen Satz von Linux-Capabilities. Ein Dienst fordert mehr mit einem Compose-Label an:

| Label | Gewährt | Verwenden für |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU-Checkpoint und -Wiederherstellung. `--checkpoint` wird in dieser Version nicht akzeptiert. Siehe [Regeln für die Live-Migration](/de/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` und `/dev/net/tun` | Einen WireGuard-Client im Container |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Jeder Dienst nutzt Host-Netzwerk, begrenzen Sie einen WireGuard-Tunnel daher auf einen Netzwerk-Namespace im Container, damit er das Routing des Hosts nicht ändert. Optionen wie `privileged: true`, `pid: host` und `ipc: host` werden unabhängig von den Labels abgelehnt, und der Docker-Daemon des Repositorys beantwortet sie mit `403`.

## Verwandte Themen

- [Dienste](/de/docs/services)
- [GPUs](/de/docs/gpu)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
