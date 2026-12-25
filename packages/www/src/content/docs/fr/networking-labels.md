---
title: "Labels de routage"
description: "Routez le trafic vers les conteneurs avec les labels rediacc automatiques, les domaines personnalisés, les labels Traefik et les middlewares."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: fr
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Labels de routage

Les labels Docker dans `docker-compose.yml` indiquent au proxy comment router vers un conteneur. Les labels `rediacc.*` sont injectés automatiquement, et les labels `traefik.*` sont ajoutés à la main pour les domaines personnalisés, TLS et les middlewares. Pour le modèle de routage, voir [Réseau](/fr/docs/networking).

## Labels automatiques

`renet compose` injecte ces labels. Ils ne s'écrivent jamais à la main.

| Label | Signification |
|---|---|
| `rediacc.service_name` | Identité du service |
| `rediacc.service_ip` | Adresse de service attribuée |
| `rediacc.network_id` | Identifiant de l'environnement du dépôt |
| `rediacc.repo_name` | Nom du dépôt |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Ports sur lesquels le service écoute |

Un conteneur qui n'a que ces labels n'obtient aucune route depuis Internet. Les services internes comme les bases de données et les caches doivent rester dans cet état. Pour donner à un service une route HTTPS automatique, ajoutez le label `rediacc.service_port` avec son port HTTP.

## Domaine personnalisé avec un seul label

`rediacc.domain` définit un domaine sans écrire de règles Traefik. Une valeur sans point est un nom court, et le domaine de base de la machine y est ajouté. Une valeur avec des points est utilisée telle quelle.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Avec un nom de machine configuré, le service obtient deux routes : `cloud.example.com` et `cloud.server-1.example.com`.

## Labels Traefik

`traefik.enable=true` indique au proxy d'utiliser les règles propres du conteneur au lieu d'une route automatique. La syntaxe est celle, standard, de [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Label | Rôle |
|---|---|
| `traefik.http.routers.<name>.rule` | Règle de routage, généralement ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS en IPv4) et `websecure-v6` (HTTPS en IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` pour les certificats automatiques |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port sur lequel l'application écoute dans le conteneur |

`<name>` est un identifiant quelconque, cohérent entre les labels d'une même route.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Les routes HTTPS publiques exigent que l'infrastructure de la machine soit d'abord configurée. Voir [Certificats TLS](/fr/docs/networking-tls) et [DNS et ports](/fr/docs/networking-dns-ports).

## Middlewares

Les middlewares modifient les requêtes et les réponses. Déclarez-en un avec des labels et attachez-le au routeur.

Activer HSTS :

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Autoriser les gros envois (ici 512 Mo) :

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Plusieurs middlewares s'enchaînent avec des virgules : `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. La [référence des middlewares Traefik](https://doc.traefik.io/traefik/middlewares/overview/) liste les autres.

## Voir aussi

- [Réseau](/fr/docs/networking)
- [Certificats TLS](/fr/docs/networking-tls)
- [DNS et ports](/fr/docs/networking-dns-ports)
