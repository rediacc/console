---
title: "Regole di rete"
description: "Indirizzi dei servizi, nomi dei servizi, route, inoltro delle porte e storage all'interno di un repository Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: it
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Regole di rete

Ogni repository ha il proprio daemon Docker e il proprio intervallo di indirizzi privati, e ogni servizio ne ottiene uno. Queste regole descrivono come i servizi si trovano tra loro, come il traffico li raggiunge dall'esterno e dove risiedono i loro dati.

## Indirizzi e isolamento

- **Un indirizzo per servizio.** Un servizio si lega a `0.0.0.0` o `localhost`, e ciascuno finisce comunque sul proprio indirizzo. Legarsi a `${SERVICE_IP}` funziona ancora ma non è obbligatorio.
- **Gli health check** possono usare `localhost` o `${SERVICE_IP}`.
- **Non possono verificarsi conflitti di porta tra repository.**
- **Un repository non può raggiungerne un altro.** Le connessioni verso indirizzi fuori dall'intervallo del repository sono bloccate. Anche un fork è gestito: le sue connessioni verso gli indirizzi del genitore raggiungono i servizi propri del fork, così legge la propria copia dei dati e mai quella del genitore.
- **Un semplice `docker run` non ha rete.** Il daemon del repository disattiva la rete bridge, quindi un container avviato a mano non ha accesso alla rete. Usa `renet compose`, oppure passa `--network host` a un container usa e getta.

## Nomi dei servizi

Ogni servizio si connette agli altri tramite il nome del servizio compose, come `db` o `redis`. Ogni nome si risolve nell'indirizzo giusto all'interno del repository. Il DNS proprio di Docker non funziona con la rete host.

Non memorizzare `${DB_IP}` o indirizzi grezzi in file o database. Un fork reindirizza gli indirizzi del genitore, ma solo di una generazione: il fork di un fork contiene ancora indirizzi che non portano da nessuna parte. Un nome si risolve sempre correttamente.

## Route

Il nome del servizio compose è la prima parte dell'URL della route.

| Repository | URL |
|------------|-----|
| Originale | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Con un token Cloudflare, i fork usano il certificato wildcard del genitore e non ne richiedono uno nuovo. Senza token, ogni indirizzo di un fork ottiene [un certificato proprio](/it/docs/networking-tls). Un dominio personalizzato usa etichette Traefik e appartiene al repository originale, quindi non si adatta ai fork. La configurazione di domini e TLS è in [Configurazione del traffico pubblico](/it/docs/setup-infrastructure).

Inoltra le porte non HTTP con le etichette:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Storage

- Tutto ciò che Docker memorizza, comprese immagini, volumi con nome e livelli dei container, sta all'interno del repository cifrato. Viene sottoposto a backup e clonato insieme al repository.
- Per chiarezza si consigliano i bind mount sotto `${REDIACC_WORKING_DIR}`. Anche i volumi con nome sono sicuri.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Gli snapshot catturano l'intero repository, compresi i dati dei bind mount.
- Il datastore è un pool a dimensione fissa. `rdc machine status <machine> --system` mostra lo spazio libero. Per ingrandirlo, vedi [Far crescere un datastore](/it/docs/setup-datastore#grow-a-datastore).

## Correlati

- [Regole di Rediacc](/it/docs/rules-of-rediacc)
- [Networking](/it/docs/networking)
- [Servizi](/it/docs/services)
