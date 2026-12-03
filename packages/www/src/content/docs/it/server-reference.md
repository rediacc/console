---
title: "Riferimento del server"
description: "Struttura delle directory, servizi systemd e flussi di lavoro quotidiani per lavorare direttamente su un server Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: it
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Riferimento del server

Questa pagina descrive l'aspetto di un server Rediacc via SSH: dove stanno i file, quali servizi girano e come svolgere le attività comuni. La maggior parte del lavoro si fa da una workstation con `rdc`. L'accesso diretto al server serve per il debug. Per l'architettura, vedi [Architettura](/it/docs/architecture), e per la differenza tra i due strumenti, [rdc vs renet](/it/docs/rdc-vs-renet).

## Struttura delle directory

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` è l'ID di rete del repository, mostrato da `renet list repositories`.

## Servizi systemd

Ogni repository ha queste unità:

| Unità | Scopo |
|---|---|
| `rediacc-docker-{id}.service` e `.socket` | Daemon Docker isolato e il suo socket |
| `rediacc-loopback-{id}.service` | Alias degli IP loopback |
| `rediacc-k3s-{id}.service` | Nodo del cluster (solo sugli host di cluster) |

Condivise da tutti i repository:

| Unità | Scopo |
|---|---|
| `rediacc-router.service` | Rilevamento delle route |
| `rediacc-autostart.service` | Monta i repository al boot |
| `rediacc-autostart-reconcile.timer` | Ogni pochi minuti, riavvia i repository con avvio automatico che si sono fermati |

## Attività comuni

Tutti i comandi `renet` richiedono root. `renet compose` e `renet docker` richiedono `--` prima degli argomenti da inoltrare.

### Eseguire un comando in un container

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Ricreare i servizi dopo una modifica di configurazione

Esegui dalla directory che contiene `docker-compose.yml`:

```bash
sudo renet compose -- up -d
```

Ogni container modificato viene ricreato.

### Trovare quale daemon esegue un container

```bash
renet list containers
```

Lo stesso socket Docker è raggiungibile direttamente con `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Creare e avviare un repository

1. Crealo. La cifratura è attiva per impostazione predefinita:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Aggiungi `docker-compose.yml`, `Rediaccfile` e `.rediacc.json` al mount.
3. Avvialo:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Suggerimenti

- Esegui compose dalla directory che contiene `docker-compose.yml`.
- Non modificare mai le assegnazioni degli slot in `.rediacc.json` dopo il deploy.
- Usa i percorsi dei socket `/run/rediacc/...`, non quelli legacy `/var/run/`.
- Esegui ogni tanto `renet prune --dry-run` per trovare reti e IP orfani.
- Crea uno snapshot di backup prima di modifiche rischiose (`rdc backup snapshot`).
- Perdere la password di un repository significa perderne i dati.

## Correlati

- [Riferimento del server: comandi](/it/docs/server-reference-commands)
- [Riferimento del server: storage](/it/docs/server-reference-storage)
- [Networking](/it/docs/networking)
- [Hub](/it/docs/hub)
