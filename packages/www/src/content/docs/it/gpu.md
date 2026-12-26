---
title: "GPU"
description: "Dai a un repository l'accesso a una GPU tramite una concessione di dispositivo CDI: elenca le GPU della macchina, concedi e revoca dispositivi, riserva una scheda in esclusiva ed esegui su WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: it
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU

Un repository raggiunge una GPU solo tramite una **concessione di dispositivo**. La macchina pubblica le proprie GPU come dispositivi con nome, e un operatore concede a un repository i nomi che può usare. Un repository senza concessione non ottiene alcuna GPU, e un [fork](/it/docs/repositories) parte senza concessione anche quando il genitore ne ha una.

Ogni nome di dispositivo segue il Container Device Interface (CDI) usato da Docker 25 e successivi, nella forma `<vendor>/<class>=<device>`, per esempio `nvidia.com/gpu=all`.

## Come funziona una concessione

Ogni repository esegue il proprio daemon Docker, che rifiuta ogni modo di collegare hardware a un container, quindi i flag di `docker run` non possono raggiungere una GPU. La concessione è l'unica porta.

- Una concessione indica esattamente un dispositivo: `nvidia.com/gpu=all` ammette quel nome e non `nvidia.com/gpu=0`.
- Ha effetto alla richiesta Docker successiva, senza riavviare il daemon.
- Un nome scritto in modo errato viene rifiutato quando la concessione viene scritta.
- Fork e copie richiedono una concessione propria.

## Configurare la macchina

`rdc machine setup <machine>` rileva le GPU della macchina. Quando è presente una GPU NVIDIA, la configurazione installa anche il NVIDIA Container Toolkit e ne pubblica i dispositivi, e li aggiorna a ogni esecuzione così da seguire i cambi di driver.

Nomi dei dispositivi:

- NVIDIA: `nvidia.com/gpu=all` e un nome per ogni scheda.
- Qualsiasi render node, senza software del produttore sull'host: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` per scheda, oppure `all`. Il calcolo AMD richiede le librerie ROCm nell'immagine del container.

## Elencare, concedere e revocare

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` mostra ogni GPU con nome, versione del driver, memoria e piattaforma (nativa o WSL), ogni nome di dispositivo che può essere concesso e i repository che detengono ciascuno. Aggiungi `-o json` per l'inventario completo. Sia `grant` sia `revoke` si possono ripetere con valori diversi di `--device`.

Dopo una concessione, `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` funziona in quel repository. Senza la concessione viene rifiutato e il messaggio indica la concessione mancante. Un dispositivo revocato resta ai container che lo possiedono già finché non vengono riavviati.

## Concessioni esclusive

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Una concessione esclusiva riserva un dispositivo a un solo repository: viene rifiutata quando un altro repository detiene il nome, e le concessioni successive di quel nome vengono rifiutate finché è attiva. È una prenotazione, non uno scheduler, quindi i container all'interno del repository con la concessione condividono comunque la scheda.

## Strumenti dell'host in un Rediaccfile

Uno strumento dell'host come `nvidia-smi`, chiamato da `up()` o `down()`, usa la stessa concessione. Senza di essa, lo strumento fallisce con il dispositivo mancante e il journal indica il comando di concessione. Uno strumento che richiede più del dispositivo ha bisogno di una concessione di percorso, vedi [Privilegi](/it/docs/services-privileges).

## Forme che restano rifiutate

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, dispositivi `/dev/dri` o `/dev/kfd` grezzi, bind sotto `/dev` e regole cgroup dei dispositivi sono tutti rifiutati, con o senza concessione. Usa invece il nome CDI (`--device nvidia.com/gpu=all`, oppure `devices:` in compose, oppure `rediacc.io/dri=renderD128`). `group_add` con `video` o `render` è accettato ma non concede nulla.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Su WSL2 è il driver di Windows a fornire la GPU. La macchina riporta la propria piattaforma come `wsl`, e la configurazione pubblica i dispositivi NVIDIA in forma WSL. Un aggiornamento del driver su Windows viene recepito alla successiva esecuzione di `rdc machine setup`. Concessione, elenco e revoca funzionano come su una macchina nativa.

## Correlati

- [Privilegi e capability](/it/docs/services-privileges)
- [Servizi](/it/docs/services)
- [Repository](/it/docs/repositories)
