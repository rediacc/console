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
sourceHash: "773739ef8badfe13"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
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

Les certificats génériques sont émis par dépôt au premier déploiement via Let's Encrypt, avec un défi DNS-01. Let's Encrypt autorise 50 certificats par domaine enregistré et par semaine. Comme chaque dépôt obtient un certificat générique, créer 50 dépôts ou plus sous un même domaine en une semaine atteint le plafond. Les forks réutilisent le certificat de leur parent et n'utilisent rien du quota.

## Voir aussi

- [Réseau](/fr/docs/networking)
- [Limites et quotas](/fr/docs/limits)
