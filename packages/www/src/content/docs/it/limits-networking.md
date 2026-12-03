---
title: Porte, route e certificati
description: Quali porte apre Rediacc, come esporne altre e i limiti delle route HTTPS e dei certificati.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: it
sourceHash: "773739ef8badfe13"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Porte, route e certificati

Una macchina non apre alcuna porta finché non viene configurato un IP pubblico con `rdc machine infra set <machine> --public-ipv4 <ip>`. Dopo di che resta aperto un piccolo insieme fisso, e tutto il resto rimane chiuso finché non viene richiesto.

## Porte aperte per impostazione predefinita

| Porta | Protocollo | Scopo |
|---|---|---|
| 80 | TCP | HTTP, gestito da Traefik |
| 443 | TCP | HTTPS, gestito da Traefik |
| 10000-10010 | TCP | Intervallo per l'inoltro TCP gestito da Rediacc |

Le porte 80 e 443 differiscono dalle porte TCP grezze. Il reverse proxy controlla ogni richiesta rispetto a una tabella di instradamento esplicita. Una richiesta per un dominio senza servizio configurato riceve un 404 e non raggiunge mai il codice dell'applicazione.

## Aprire un'altra porta

Le porte di database, cache, message broker, DNS e posta sono chiuse per impostazione predefinita. Per esporre una porta di un servizio, aggiungi etichette nel suo file compose:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Per aprire una porta per ogni servizio di una macchina:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Evita di esporre all'esterno le porte di database o cache. Un servizio web usa le route HTTPS automatiche, e un servizio di storage resta interno.

## Route HTTPS e certificati

Ogni servizio con l'etichetta `rediacc.service_port` ottiene automaticamente una route HTTPS. Il numero di route è limitato solo dal tetto di 61 servizi del repository.

Un certificato wildcard viene emesso per ogni repository alla prima distribuzione tramite Let's Encrypt, con una sfida DNS-01. Let's Encrypt consente 50 certificati per dominio registrato a settimana. Poiché ogni repository ottiene un certificato wildcard, creare 50 o più repository sotto uno stesso dominio in una settimana raggiunge il limite. Un fork riusa il certificato del genitore e non consuma alcuna quota.

## Correlati

- [Networking](/it/docs/networking)
- [Limiti e quote](/it/docs/limits)
