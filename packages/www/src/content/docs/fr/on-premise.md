---
title: "Installation sur site"
description: "Installez le serveur de comptes Rediacc sur une machine contrôlée par l'opérateur avec une seule commande, et gardez-le à jour."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: fr
sourceHash: "ad1d0279cc629974"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Installation sur site

Rediacc peut exécuter le serveur de comptes, le portail web et la distribution de la CLI sur une infrastructure que le client contrôle. `rdc server install` fait tout le travail sur une machine joignable par SSH : contrôles de la machine, configuration de renet, DNS, TLS, génération des clés, licences, démarrage et compte propriétaire. Un compte enregistré est requis (`rdc auth login`). Le serveur gère ensuite ses propres licences dans les limites de l'offre.

Chaque valeur a une option. Dans un terminal, une valeur manquante est demandée. Avec `--yes`, rien n'est demandé et une valeur manquante est refusée. Chaque étape est enregistrée : une nouvelle exécution saute ce qui est fait.

## Installer

La machine doit déjà exister : un serveur dans un centre de données ou un appareil sur le réseau local. Les VM cloud sont créées d'abord avec `rdc machine provision`.

1. Installez sur une machine configurée, ou enregistrez-en une nouvelle par son adresse :

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` et `--name` définissent le port SSH et le nom de la machine enregistrée.

2. Créez les enregistrements DNS que l'installation affiche. Elle liste les enregistrements A et AAAA du domaine du serveur et de son domaine de magasin de sauvegarde (`--store-domain`) et attend que les deux se résolvent. Aucun enregistrement n'est écrit dans une zone. `--no-dns-wait` les affiche et continue, ce qui convient à un nom du réseau local.

3. Choisissez une méthode TLS avec `--tls` :

   | Méthode | Nécessite |
   |---|---|
   | `letsencrypt` | Ports 80 et 443 joignables depuis Internet. `--cert-email` reçoit les avis d'expiration. |
   | `cloudflare` | `--cf-token`, pour le défi DNS-01 |
   | `byo` | `--tls-cert` et `--tls-key` pour un certificat PEM couvrant les deux domaines. `--tls-ca` nomme l'autorité utilisée par le contrôle de santé. |

4. Enregistrez le bundle de récupération. Dans un terminal, l'installation se termine en l'affichant une fois : les clés de signature et les identifiants du magasin d'objets. Il n'est jamais journalisé et ne fait jamais partie de `--output json`. Écrivez-le de nouveau à tout moment :

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` écrit le fichier avec des permissions réservées au propriétaire. Sans lui, le bundle va sur la sortie standard. `--bws-project <id>` copie aussi les clés vers un projet Bitwarden Secrets Manager. Sans lui, les clés ne quittent la machine que dans le bundle de récupération.

L'image du serveur est par défaut `ghcr.io/rediacc/server:latest`. `--image` choisit une autre référence, `--image-file` envoie un tar `docker save`, et `--local-image` enregistre l'`--image` depuis le Docker local et l'envoie. Les deux dernières évitent l'accès à un registre depuis la machine.

## Vérifier l'état

```bash
rdc server status accounts.example.com
```

L'état affiche la santé, l'offre, le certificat et l'image. `--machine` et `--repo` désignent la cible lorsque l'appareil n'a pas d'enregistrement d'installation pour le domaine.

## Mettre à jour

| Composant | Commande |
|---|---|
| CLI | `rdc update` |
| renet sur la machine | `rdc machine setup <machine>` |
| Image du serveur et modèle | `rdc server upgrade <domain>` |

`rdc server upgrade` forke le dépôt comme point de retour arrière, place la nouvelle image, réapplique le modèle lorsque celui intégré est plus récent, et redémarre. Elle accepte `--image`, `--image-file` et `--local-image` comme l'installation.

## Voir aussi

- [Licences sur site](/fr/docs/on-premise-licensing) : certificats de délégation et renouvellement
- [Sur site hors ligne et CLI](/fr/docs/on-premise-offline) : installations isolées du réseau et CLI depuis le serveur
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Canaux de publication](/fr/docs/release-channels)
