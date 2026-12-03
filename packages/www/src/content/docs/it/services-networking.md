---
title: "Rete dei servizi"
description: "Come i servizi ottengono gli IP loopback, come i container si raggiungono per nome e come si comportano le policy di riavvio."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: it
sourceHash: "3e717c7f0501abc7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Rete dei servizi

Ogni repository ottiene una propria sottorete di 64 indirizzi loopback nell'intervallo `127.x.x.x`, e ogni servizio si lega a un indirizzo univoco al suo interno. Servizi in repository diversi possono usare le stesse porte senza conflitti. Per come i servizi vengono esposti tramite il reverse proxy, vedi [Networking](/it/docs/networking).

## La mappa dei servizi

`.rediacc.json` nella radice del repository associa ogni nome di servizio a uno **slot**, e ogni slot è un indirizzo della sottorete:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Il file non va scritto a mano. `rdc repo up` analizza ogni directory che ha un Rediaccfile alla ricerca di un file compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` o `compose.yaml`), aggiunge i nuovi servizi al primo slot libero e salva il risultato.

L'indirizzo di un servizio è `slot + 2` nella sottorete del repository. Sono riservati i primi due indirizzi e l'ultimo, quindi un repository contiene fino a 61 servizi (slot da 0 a 60). Per l'ID di rete `2816`, la base è `127.0.11.0`:

| Servizio | Slot | Indirizzo |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

Ogni indirizzo viene esportato al Rediaccfile come `{SERVICE}_IP`, con il nome in maiuscolo e i trattini trasformati in underscore: `listmonk-app` diventa `LISTMONK_APP_IP`.

## Usare i servizi in compose

`renet compose` imposta la rete host su ogni servizio. Non aggiungere `network_mode: host` a mano. Un servizio può legarsi a `0.0.0.0` o a `localhost` e finisce comunque sul proprio indirizzo. Per connetterti a un altro servizio, usa il suo **nome di servizio**, che si risolve nell'indirizzo giusto, fork compresi.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Non inserire `${POSTGRES_IP}` nelle stringhe di connessione memorizzate in database o file di configurazione. Così si incorpora un IP grezzo, si rompe l'isolamento dei fork e la convalida fallisce.

Un fork ottiene route sotto il sottodominio del genitore, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Un dominio personalizzato viene saltato per i fork.

## Policy di riavvio

`restart: always`, `unless-stopped` e `on-failure` si possono tenere in compose senza rischi. Rediacc li sostituisce con `restart: no` sui container in esecuzione, così il riavvio proprio di Docker non può riprendere un container da uno stato obsoleto durante checkpoint e ripristino. Il valore originale viene memorizzato in `.rediacc.json` sotto `services.<name>.restart_policy`, e un watchdog a livello di macchina riavvia i container fermi in base a esso.

- Il watchdog attende 30 secondi dopo un arresto, così non contrasta un operatore che ha appena eseguito `docker stop`.
- `on-failure` riavvia solo dopo un'uscita diversa da zero. Un arresto pulito (uscita 0) non è un errore e resta fermo.
- Un container fermato di proposito per un backup a freddo viene riavviato poi, qualunque sia la sua policy.
- `docker inspect` mostra sempre `no`. La policy salvata in `.rediacc.json` è l'intento reale.
- Una policy salvata non aggiornata si corregge eseguendo di nuovo `rdc repo up`, che ricrea il container.

## La rete bridge è disattivata

Il daemon Docker di un repository non ha alcuna rete bridge. Un semplice `docker run <image>` in una shell del repository parte, ma il container ha solo un'interfaccia loopback, nessun DNS e nessun accesso in uscita, perché altrimenti si aggirerebbe l'isolamento loopback tra repository. Usa `renet compose` per i servizi. Per il debug estemporaneo, passa `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Correlati

- [Servizi](/it/docs/services)
- [Networking](/it/docs/networking)
- [Backup e ripristino](/it/docs/backup-restore)
