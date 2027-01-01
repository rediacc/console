---
title: "Installation sur site"
description: "Installez le serveur de compte Rediacc sur une machine contrôlée par l'opérateur avec une seule commande, et gardez-le à jour."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: fr
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# Installation sur site

Rediacc peut exécuter le serveur de compte, le portail web et la distribution de la CLI sur une infrastructure que le client contrôle. `rdc server install` fait tout le travail sur une machine joignable par SSH : contrôles de la machine, configuration de l'agent Rediacc, DNS, TLS, génération des clés, licences, démarrage et compte propriétaire. Un compte enregistré est requis (`rdc auth login`). Le serveur gère ensuite ses propres licences dans les limites du forfait.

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
   | `letsencrypt` | Port 443 joignable depuis Internet. Let's Encrypt reçoit l'adresse de `--cert-email`, mais n'envoie pas d'avis d'expiration. |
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

L'état affiche la santé, le forfait, le certificat et l'image. `--machine` et `--repo` désignent la cible lorsque l'appareil n'a pas d'enregistrement d'installation pour le domaine.

## Passkeys et stockage de configuration

Le [stockage de configuration](/fr/docs/config-storage) a besoin de passkeys, et le navigateur lie chaque passkey au domaine du portail. Le serveur tire les deux valeurs de son adresse publique : une installation avec `--domain` ne demande donc aucun réglage de plus. Deux variables du fichier `secrets.env` du serveur permettent de les remplacer :

| Variable | Valeur |
|---|---|
| `WEBAUTHN_ORIGIN` | L'adresse à laquelle le portail s'ouvre, par exemple `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Le domaine auquel les passkeys sont liées : l'hôte de cette adresse ou un domaine parent |

Si une valeur imposée ne peut pas fonctionner, le serveur ne démarre pas et le journal indique laquelle corriger. Avec une adresse IP ou en HTTP simple, les navigateurs ne proposent pas de passkeys. Le serveur fonctionne alors sans stockage de configuration et en note la raison dans le journal.

Changer de domaine par la suite rend les passkeys existantes inutilisables. Les membres rouvrent le stockage de configuration avec leur kit de récupération, puis ajoutent une nouvelle passkey.

## Mettre à jour

| Composant | Commande |
|---|---|
| CLI | `rdc update` |
| L'agent Rediacc sur la machine | `rdc machine setup <machine>` |
| Image du serveur et modèle | `rdc server upgrade <domain>` |

`rdc server upgrade` forke le dépôt comme point de retour arrière, place la nouvelle image, réapplique le modèle lorsque celui intégré est plus récent, et redémarre. Elle accepte `--image`, `--image-file` et `--local-image` comme l'installation.

## Point d'accès MCP distant

Le serveur héberge aussi le [point d'accès MCP distant](/fr/docs/ai-agents-mcp-remote) sous `/mcp` : un agent se connecte donc à `/mcp/g/<grantId>` sur le domaine du serveur lui-même, et non à une adresse `mcp.<region>.rediacc.cloud`. Le même gestionnaire que dans le cloud s'exécute ici, sur la base de données du serveur, avec les mêmes limites de 60 appels par minute et 5 appels simultanés par autorisation.

Les appels d'outils s'exécutent sur un daemon que l'organisation contrôle, lancé avec `rdc serve --mode daemon` et `REDIACC_TOKEN` défini avec un jeton disposant des portées `proxy:exec` et `audit:write`, créé par un propriétaire ou un administrateur (voir [Proxy et exécuteur](/fr/docs/proxy-and-executor)). Le serveur l'atteint via le paramètre `EXECUTOR_URL`, ou via une URL d'exécuteur enregistrée sur l'organisation lorsqu'une installation en dessert plusieurs. L'URL doit être en HTTPS, ou en HTTP vers une adresse de bouclage uniquement, et un certificat d'autorité enregistré épingle le certificat du daemon. Une organisation sans daemon utilisable reçoit `EXECUTOR_NOT_MAPPED` ou `EXECUTOR_ENDPOINT_REFUSED`, jamais le daemon d'une autre organisation. La licence dont une commande a besoin est émise au nom de la personne qui l'a appelée.

Différences avec le cloud :

- Aucun Cloudflare n'est présent sur le chemin. Les secrets que le cloud conserve comme secrets de Worker sont ici des variables d'environnement ou de la configuration sur l'hôte du serveur, si bien que l'accès à cet hôte remplace la frontière des secrets de Worker.
- Les deux clés de signature des requêtes sont aléatoires à chaque processus. Une connexion ou une confirmation en cours pendant un redémarrage est redemandée.
- Les clients OAuth qui s'enregistrent via un document de métadonnées exigent que le serveur le récupère : un hôte sans accès à internet ne peut donc pas les enregistrer. Le jeton porteur de l'agent fonctionne toujours.

## Voir aussi

- [Licences sur site](/fr/docs/on-premise-licensing) : certificats de délégation et renouvellement
- [Sur site hors ligne et CLI](/fr/docs/on-premise-offline) : installations isolées du réseau et CLI depuis le serveur
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Canaux de publication](/fr/docs/release-channels)
