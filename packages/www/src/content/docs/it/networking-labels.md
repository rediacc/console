---
title: "Etichette di routing"
description: "Instrada il traffico verso i container con le etichette rediacc automatiche, domini personalizzati, etichette Traefik e middleware."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: it
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Etichette di routing

Le etichette Docker nel `docker-compose.yml` dicono al proxy come instradare verso un container. Le etichette `rediacc.*` vengono iniettate automaticamente, e quelle `traefik.*` si aggiungono a mano per domini personalizzati, TLS e middleware. Per il modello di routing, vedi [Networking](/it/docs/networking).

## Etichette automatiche

`renet compose` inietta queste etichette. Non si scrivono mai a mano.

| Etichetta | Significato |
|---|---|
| `rediacc.service_name` | Identità del servizio |
| `rediacc.service_ip` | Indirizzo assegnato al servizio |
| `rediacc.network_id` | Identificativo dell'ambiente del repository |
| `rediacc.repo_name` | Nome del repository |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Porte su cui il servizio è in ascolto |

Un container con solo queste etichette non riceve alcuna route da internet. Servizi interni come database e cache dovrebbero restare in questo stato. Per dare a un servizio una route HTTPS automatica, aggiungi l'etichetta `rediacc.service_port` con la sua porta HTTP.

## Dominio personalizzato con un'etichetta

`rediacc.domain` imposta un dominio senza scrivere regole Traefik. Un valore senza punti è un nome breve, e a esso viene aggiunto il dominio base della macchina. Un valore con punti viene usato così com'è.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Con un nome di macchina configurato, il servizio ottiene due route: `cloud.example.com` e `cloud.server-1.example.com`.

## Etichette Traefik

`traefik.enable=true` dice al proxy di usare le regole proprie del container invece di una route automatica. La sintassi è quella standard di [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Etichetta | Scopo |
|---|---|
| `traefik.http.routers.<name>.rule` | Regola di routing, di solito ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS su IPv4) e `websecure-v6` (HTTPS su IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` per i certificati automatici |
| `traefik.http.services.<name>.loadbalancer.server.port` | Porta su cui l'applicazione è in ascolto dentro il container |

`<name>` è un identificatore qualsiasi, coerente tra le etichette di una stessa route.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Le route HTTPS pubbliche richiedono prima la configurazione dell'infrastruttura della macchina. Vedi [Certificati TLS](/it/docs/networking-tls) e [DNS e porte](/it/docs/networking-dns-ports).

## Middleware

Un middleware modifica richieste e risposte. Dichiaralo con le etichette e collegalo al router.

Attivare HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Consentire upload di grandi dimensioni (qui 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Più middleware si concatenano con virgole: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Il [riferimento dei middleware Traefik](https://doc.traefik.io/traefik/middlewares/overview/) elenca gli altri.

## Correlati

- [Networking](/it/docs/networking)
- [Certificati TLS](/it/docs/networking-tls)
- [DNS e porte](/it/docs/networking-dns-ports)
