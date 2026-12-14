---
title: Anforderungen
description: Unterstützte Workstation- und Server-Plattformen für den Betrieb von Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: de
sourceHash: "b8b4753d2bab81c4"
sourceCommit: "c069840acb0ffb53e2cd02b1e09f1d7bfd502425"
---

# Anforderungen

Beteiligt sind zwei Maschinen: eine Workstation, auf der die `rdc`-CLI läuft, und ein oder mehrere Server, die Repositories hosten. Die Workstation steuert die Server über SSH, sodass sich die Anforderungen auf beiden Seiten unterscheiden.

## Workstation

| Plattform | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel oder Apple Silicon |
| Linux x86_64 | glibc 2.31 oder neuer (Ubuntu 20.04, Debian 11, Fedora 34 oder neuer) |
| Windows | 10, über das PowerShell-Installationsprogramm |

Die Workstation braucht außerdem ein SSH-Schlüsselpaar und Netzwerkzugriff auf den SSH-Port jedes Servers (standardmäßig 22). Alpine 3.19+ und Arch Linux können die CLI ebenfalls installieren, aber nicht als Server. Siehe [Installation](/de/docs/installation).

## Server

Der Server führt `renet` als Root aus. Es verwaltet verschlüsselte Disk-Images und einen isolierten Docker-Daemon pro Repository. Die Wahl zwischen den beiden Binärdateien erklärt [rdc vs renet](/de/docs/rdc-vs-renet).

### Unterstützte Betriebssysteme

Fünf Distributionen werden bei jedem Pull Request getestet und sind die einzigen unterstützten. Alle laufen auf `x86_64`.

| OS | Version | Kernel | Mandatory Access Control |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (empfohlen) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor verfügbar |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, mit UEK | UEK | SELinux enforcing |

Andere systemd-Distributionen mit Docker und cryptsetup funktionieren möglicherweise, können aber bei einem Upgrade ohne Vorwarnung brechen.

Der verschlüsselte Speicher von Rediacc braucht das Kernel-Modul `btrfs`. Der Standard-Kernel von RHEL 10 wird ohne es ausgeliefert, daher können Rocky Linux 10, AlmaLinux 10 und RHEL 10 keine Server sein. Oracle Linux 10 kann es, weil sein Unbreakable Enterprise Kernel (UEK) btrfs enthält.

### Oracle Linux 10: Landlock aktivieren

Landlock ist in UEK eingebaut, fehlt aber in der Standard-Boot-Liste, und Repository-Shells und Übertragungen brauchen es. Fügen Sie es hinzu und starten Sie dann neu:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Sicherheitsrichtlinien

Das Setup installiert keine eigene SELinux-Richtlinie und kein eigenes AppArmor-Profil. Repository-Container laufen auf jedem unterstützten OS unter der Standard-Container-Richtlinie des Hosts. Die einzige Ausnahme ist ein Container, der für Checkpoint und Wiederherstellung gelabelt ist und ohne AppArmor-Einschränkung läuft. Hosts, die eine strengere Container-Einschränkung brauchen, müssen sie vor dem Deployment konfigurieren. Zu Ablehnungen beim Setup siehe [Regeln von Rediacc](/de/docs/rules-of-rediacc) und [Fehlerbehebung](/de/docs/troubleshooting).

### Konto und Ressourcen

- Ein Benutzer mit `sudo`-Rechten, am besten ohne Passwort
- Der öffentliche Schlüssel der Workstation in `~/.ssh/authorized_keys`
- Mindestens 20 GB freier Plattenplatz, mehr für größere Workloads
- Internetzugang, um Docker-Images zu ziehen, oder eine private Registry

### Vom Setup installiert

`rdc machine setup` installiert Docker, containerd, cryptsetup und die Binärdatei `renet`. Nichts davon muss von Hand installiert werden. Mit `--offline` müssen Docker und seine Werkzeuge bereits vorhanden sein.

**Mehr als eine Maschine.** Für den Anfang genügt ein Server. Wer darüber hinauswächst, geht bis zu vier Schritte, jeder davon optional:

1. **Ein Server.** `rdc machine setup` legt einen lokalen Datastore an, ein dateibasiertes btrfs-Dateisystem auf der eigenen Platte des Servers. Siehe [Datastores](/de/docs/setup-datastore).
2. **Mehrere Server.** `rdc repo push <repo> --to <machine>` kopiert ein Repository auf einen anderen Server, und `rdc repo migrate <repo> --to <machine>` verschiebt es dorthin, während es weiterläuft. Siehe [Maschine-zu-Maschine-Kopien](/de/docs/backup-restore-machine-copy) und [Ein Repository migrieren](/de/docs/repositories-migrate).
3. **Gemeinsamer Speicher.** Ein Datastore auf einem externen Ceph-Cluster verteilt seine Daten auf viele Platten und Maschinen. Eine Maschine hält ihn jeweils, und `rdc datastore attach <datastore> --to <machine>` hängt ihn an eine andere um, sodass der Speicher einer ausgefallenen Maschine übernommen werden kann (`--force` sperrt einen Halter aus, der ihn nicht sauber abgegeben hat). Siehe [Ceph für gemeinsamen Speicher nutzen](/de/docs/setup-datastore#ceph-für-gemeinsamen-speicher-nutzen).
4. **Cluster.** `rdc cluster create` baut einen Kubernetes-Cluster (k3s) auf. Liegen seine Volumes auf Ceph, kopieren oder verschieben `rdc cluster fork` und `rdc cluster migrate` einen ganzen laufenden Cluster auf andere Maschinen am selben Ceph-Speicher. Siehe [Kubernetes](/de/docs/kubernetes) und [Kubernetes-Cluster](/de/docs/kubernetes-clusters).

Jede Maschine in einem Cluster belegt eine Floating-Lizenz. Siehe [Maschinen-Slots und Cluster](/de/docs/subscription-licensing-slots#cluster).

## Lokale virtuelle Maschinen

Das lokale Testen von Deployments mit `rdc ops` braucht KVM unter Linux oder QEMU unter macOS. Siehe [Experimentelle VMs](/de/docs/experimental-vms).

## Verwandte Themen

- [Installation](/de/docs/installation)
- [Maschineneinrichtung](/de/docs/setup)
- [Schnellstart](/de/docs/quick-start)
- [Limits & Kontingente](/de/docs/limits) und [Abonnement & Lizenzierung](/de/docs/subscription-licensing) für die Maschinenlimits der Pläne
