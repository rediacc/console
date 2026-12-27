---
title: Ports, routes et certificats
description: "Quels ports Rediacc ouvre, comment en exposer d'autres, et les limites des routes HTTPS et des certificats."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: fr
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Ports, routes et certificats

Une machine n'ouvre aucun port tant qu'une IP publique n'est pas configurée avec `rdc machine infra set <machine> --public-ipv4 <ip>`. Ensuite, un petit ensemble fixe est ouvert et tout le reste reste fermé tant qu'il n'est pas demandé.

## Ports ouverts par défaut

| Port | Protocole | Rôle |
|---|---|---|
| 80 | TCP | HTTP, géré par Traefik |
| 443 | TCP | HTTPS, géré par Traefik |
| 10000-10010 | TCP | Plage pour la redirection TCP gérée par Rediacc |

Les ports 80 et 443 diffèrent des ports TCP bruts. Le proxy inverse vérifie chaque requête par rapport à une table de routage explicite. Une requête pour un domaine sans service configuré reçoit un 404 et n'atteint jamais le code applicatif.

## Ouvrir un autre port

Les ports des bases de données, des caches, des courtiers de messages, du DNS et de la messagerie sont fermés par défaut. Pour exposer un port d'un service, ajoutez des labels dans son fichier compose :

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Pour ouvrir un port pour tous les services d'une machine :

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Évitez d'exposer à l'extérieur les ports des bases de données ou des caches. Les services web utilisent des routes HTTPS automatiques, et les services de stockage restent internes.

## Routes HTTPS et certificats

Chaque service portant le label `rediacc.service_port` reçoit automatiquement une route HTTPS. Le nombre de routes n'est limité que par le plafond de 61 services du dépôt.

Les certificats viennent de Let's Encrypt, qui en autorise 50 nouveaux par domaine enregistré et par semaine. La vitesse à laquelle ce plafond est atteint dépend du [token Cloudflare](/fr/docs/networking-tls#configure-issuance) :

- **Avec un token**, chaque dépôt obtient un certificat générique à son premier déploiement, et ses forks l'utilisent. 50 nouveaux dépôts sous un même domaine en une semaine atteignent le plafond.
- **Sans token**, chaque adresse obtient son propre certificat : un nouveau fork en demande donc un par service web. 50 nouvelles adresses en une semaine atteignent le plafond.

## Voir aussi

- [Réseau](/fr/docs/networking)
- [Limites et quotas](/fr/docs/limits)
