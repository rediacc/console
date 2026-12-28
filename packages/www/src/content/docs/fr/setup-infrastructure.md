---
title: "Configuration du trafic public"
description: "Définissez le domaine de base, les adresses publiques et le contact TLS d'une machine, puis poussez la configuration du proxy."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: fr
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configuration du trafic public

Une machine qui sert des dépôts sur Internet a besoin d'un domaine de base, de ses adresses publiques et d'un contact TLS. Ces paramètres d'infrastructure sont stockés dans la configuration, et un seul envoi déploie le proxy inverse qui route le trafic vers les services des dépôts.

## Configurer une machine

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Option | Portée | Description |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Machine | Adresse IPv4 publique |
| `--public-ipv6 <ip>` | Machine | Adresse IPv6 publique |
| `--base-domain <domain>` | Machine | Domaine de base des applications |
| `--cert-email <email>` | Configuration | Adresse que reçoit Let's Encrypt pour les certificats. Il n'envoie pas d'avis d'expiration |
| `--cf-dns-token <token>` | Configuration | Token d'API DNS Cloudflare pour le défi de certificat |
| `--tcp-ports <ports>` | Machine | Ports TCP supplémentaires à rediriger, séparés par des virgules (`25,143,993`) |
| `--udp-ports <ports>` | Machine | Ports UDP supplémentaires à rediriger (`53`) |

Les options à portée machine s'appliquent à une machine. Les options à portée configuration (`--cert-email`, `--cf-dns-token`) se définissent une fois et sont partagées par toutes les machines de la configuration. Les points d'entrée du proxy n'existent que pour les familles d'adresses configurées.

Examinez le résultat :

```bash
rdc machine infra show server-1
```

## Pousser la configuration

```bash
rdc machine infra push server-1
```

L'envoi déploie l'agent Rediacc correspondant, configure le proxy inverse et ses services, et crée les enregistrements DNS Cloudflare de la machine (`server-1.example.com` et `*.server-1.example.com`) lorsqu'un token DNS est défini. Les enregistrements manquants sont créés, les adresses modifiées sont mises à jour et les enregistrements corrects sont laissés tels quels. Sans token, le DNS est sauté avec un avertissement.

Les enregistrements génériques par dépôt sont créés par `rdc repo up`.

## Vérifier le résultat

1. Exécutez `rdc machine infra show server-1` pour confirmer les paramètres stockés.
2. Déployez un dépôt dont le service porte un label `rediacc.service_port`.
3. Ouvrez l'URL que `rdc repo up` affiche à la fin du déploiement.

Les nouvelles routes deviennent actives quelques secondes après un déploiement.

## Partager les certificats entre machines

Les certificats sont mis en cache dans la configuration. `rdc machine infra tls push <machine>` copie le cache vers une machine, `tls pull` télécharge depuis elle et `tls status` liste l'inventaire en cache. Voir [Réseau](/fr/docs/networking) pour le flux des certificats.

## Voir aussi

- [Réseau](/fr/docs/networking) pour les labels, le routage et les enregistrements DNS
- [Configuration d'une machine](/fr/docs/setup) pour la configuration de base
- [Provisionnement cloud](/fr/docs/setup-cloud-provisioning), qui peut configurer l'infrastructure automatiquement
