---
title: "Provisioning cloud"
description: "Crea e distruggi server presso un provider cloud dalla CLI rdc, con configurazione e proxy inclusi."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: it
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# Provisioning cloud

Invece di creare un server a mano, registra una volta un provider cloud e lascia che `rdc machine provision` crei la macchina virtuale, la registri e la configuri. Il provisioning passa da [OpenTofu](https://opentofu.org/), che deve essere installato sulla workstation.

## Preparazione

1. Installa OpenTofu da [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registra una chiave SSH nella configurazione, così i nuovi server si fidano di essa:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Esporta il token API del provider in una variabile d'ambiente. Il token non viene mai passato sulla riga di comando.

## Aggiungere un provider

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opzione | Descrizione |
|--------|-------------|
| `--provider <source>` | Provider noto come `linode/linode` o `hetznercloud/hcloud`. Solo alcuni sono testati. Le impostazioni per AWS, Azure e Google Cloud non sono ancora testate |
| `--source <source>` | Sorgente OpenTofu di un provider personalizzato, con `--resource`, `--ipv4-output` e `--ssh-key-attr` per mapparlo |
| `--token-env <var>` | Variabile d'ambiente che contiene il token API |
| `--region <region>`, `--type <type>`, `--image <image>` | Valori predefiniti per le nuove macchine |
| `--ssh-user <user>` | Utente SSH, `root` per impostazione predefinita |

Serve uno tra `--provider` e `--source`. `rdc provider list` mostra i provider registrati e `rdc provider remove <name>` ne elimina uno.

## Eseguire il provisioning di una macchina

```bash
rdc machine provision prod-2 --provider my-linode
```

Il comando:

1. Crea la macchina virtuale.
2. Attende SSH.
3. Registra la macchina nella configurazione.
4. Installa l'agente Rediacc e le sue dipendenze.
5. Configura il proxy e il DNS, prendendo il dominio base dalle macchine sorelle a meno che non si passi `--base-domain`.

`--region`, `--type` e `--image` sostituiscono i valori predefiniti del provider per una macchina. `--no-infra` salta il passaggio di proxy e DNS, e `--debug` stampa un output dettagliato.

## Eliminare il provisioning di una macchina

```bash
rdc machine deprovision prod-2
```

Il comando distrugge la macchina virtuale e la rimuove dalla configurazione. Chiede conferma a meno che non si passi `--force`, e funziona solo per le macchine create con `machine provision`. `--archive-repos` archivia le voci di configurazione dei repository collocati sulla macchina, con le credenziali conservate e ripristinabili.

Il comando elenca prima i repository sulla macchina. Viene rifiutato, anche con `--force`, quando uno di essi non è nominato dalla configurazione attuale o quando non si riesce a leggere l'elenco, perché il repository di un'altra configurazione andrebbe perso. Una macchina che non esiste più o non risponde più si rimuove dalla configurazione con `rdc machine remove prod-2`, che non distrugge nulla. Se il server esiste ancora, eliminalo poi presso il provider.

## Correlati

- [Configurazione della macchina](/it/docs/setup) per i server creati a mano
- [Configurazione del traffico pubblico](/it/docs/setup-infrastructure) per il passaggio di proxy e DNS
- [Backup e ripristino](/it/docs/backup-restore) per proteggere i repository prima di eliminare il provisioning
