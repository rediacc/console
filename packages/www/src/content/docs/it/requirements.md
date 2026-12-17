---
title: Requisiti
description: Piattaforme supportate per workstation e server per eseguire Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: it
sourceHash: "73c335819c2ec181"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Requisiti

Sono coinvolte due macchine: una workstation che esegue la CLI `rdc` e uno o più server che ospitano i repository. La workstation gestisce i server via SSH, quindi i requisiti dei due lati differiscono.

## Workstation

| Piattaforma | Minimo |
|----------|---------|
| macOS | 12 (Monterey), Intel o Apple Silicon |
| Linux x86_64 | glibc 2.31 o successiva (Ubuntu 20.04, Debian 11, Fedora 34 o più recenti) |
| Windows | 10, tramite l'installer PowerShell |

La workstation richiede inoltre una coppia di chiavi SSH e l'accesso di rete alla porta SSH di ogni server (22 per impostazione predefinita). Anche Alpine 3.19+ e Arch Linux possono installare la CLI, ma non come server. Vedi [Installazione](/it/docs/installation).

## Server

Il server esegue l'agente Rediacc come root. Mantiene cifrato ogni repository e dà a ciascuno un proprio daemon Docker isolato. Per sapere quale strumento gira dove, vedi [La CLI e l'agente server](/it/docs/rdc-vs-renet).

### Sistemi operativi supportati

Cinque distribuzioni vengono testate a ogni pull request e sono le uniche supportate. Girano tutte su `x86_64`.

| SO | Versione | Kernel | Controllo di accesso obbligatorio |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (consigliata) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor disponibile |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, con UEK | UEK | SELinux enforcing |

Altre distribuzioni systemd con Docker possono funzionare, ma possono rompersi a un aggiornamento senza preavviso.

Lo storage cifrato di Rediacc richiede un modulo di storage del kernel che il kernel standard di RHEL 10 non include, quindi Rocky Linux 10, AlmaLinux 10 e RHEL 10 non possono essere server. Oracle Linux 10 può, perché il suo Unbreakable Enterprise Kernel (UEK) lo include.

### Oracle Linux 10: abilitare Landlock

Landlock è incluso in UEK ma manca dall'elenco di avvio predefinito, ed è richiesto da shell e trasferimenti dei repository. Aggiungilo, poi riavvia:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Policy di sicurezza

La configurazione non installa alcuna policy SELinux o profilo AppArmor personalizzato. Ogni container di un repository gira sotto la policy predefinita dei container dell'host su ogni SO supportato. L'unica eccezione è un container con l'etichetta per checkpoint e ripristino, che gira senza il confinamento AppArmor. Gli host che richiedono un confinamento più rigido dei container devono configurarlo prima del deploy. Vedi [Regole di Rediacc](/it/docs/rules-of-rediacc) e [Risoluzione dei problemi](/it/docs/troubleshooting) per i rifiuti durante la configurazione.

### Account e risorse

- Un utente con permessi `sudo`, preferibilmente senza password
- La chiave pubblica della workstation in `~/.ssh/authorized_keys`
- Almeno 20 GB di disco libero, di più per carichi più grandi
- Accesso a internet per scaricare le immagini Docker, oppure un registry privato

### Installato dalla configurazione

`rdc machine setup` installa Docker, containerd, gli strumenti di cifratura del disco e l'agente Rediacc. Nessuno di questi richiede un'installazione manuale. Con `--offline`, Docker e i suoi strumenti devono essere già presenti.

**Più di una macchina.** Un solo server basta per iniziare. Andare oltre richiede fino a quattro passi, ciascuno facoltativo:

1. **Un server.** `rdc machine setup` crea un datastore locale sul disco del server stesso. Vedi [Datastore](/it/docs/setup-datastore).
2. **Più server.** `rdc repo push <repo> --to <machine>` copia un repository su un altro server, e `rdc repo migrate <repo> --to <machine>` lo sposta lì mentre continua a girare. Vedi [Copie da macchina a macchina](/it/docs/backup-restore-machine-copy) e [Migrare un repository](/it/docs/repositories-migrate).
3. **Storage condiviso.** Un datastore su un cluster Ceph esterno distribuisce i suoi dati su molti dischi e macchine. Una macchina alla volta lo tiene, e `rdc datastore attach <datastore> --to <machine>` lo sposta su un'altra, così lo storage di una macchina guasta può essere preso in carico (`--force` isola un detentore che non lo ha rilasciato in modo pulito). Vedi [Usare Ceph per lo storage condiviso](/it/docs/setup-datastore#usare-ceph-per-lo-storage-condiviso).
4. **Cluster.** `rdc cluster create` crea un cluster Kubernetes (k3s). Con i volumi su Ceph, `rdc cluster fork` e `rdc cluster migrate` copiano o spostano un intero cluster in esecuzione su altre macchine sullo stesso storage Ceph. Vedi [Kubernetes](/it/docs/kubernetes) e [Cluster Kubernetes](/it/docs/kubernetes-clusters).

Ogni macchina di un cluster usa una licenza flottante. Vedi [Slot delle macchine e cluster](/it/docs/subscription-licensing-slots#cluster).

## Macchine virtuali locali

Provare le distribuzioni in locale con `rdc ops` richiede KVM su Linux o QEMU su macOS. Vedi [VM sperimentali](/it/docs/experimental-vms).

## Correlati

- [Installazione](/it/docs/installation)
- [Configurazione della macchina](/it/docs/setup)
- [Quick Start](/it/docs/quick-start)
- [Limiti e quote](/it/docs/limits) e [Abbonamento e licenze](/it/docs/subscription-licensing) per i limiti di macchine dei piani
