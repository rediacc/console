---
title: Limites et quotas
description: "Référence des limites, des maximums et des quotas qui s'appliquent aux dépôts, aux services, au réseau et au stockage de Rediacc."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: fr
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limites et quotas

Cette page rassemble les limites qui façonnent un déploiement. Trois sont strictes et ne bougent pas avec le matériel : 61 services par dépôt, un noyau Linux 6.1 minimum et le plafond de Let's Encrypt sur les certificats par domaine. Tout le reste est souple et grandit avec la machine. Les valeurs qui dépendent du forfait (taille des dépôts, utilisateurs, dépôts, stockage de sauvegarde hébergé) figurent sur la [page des tarifs](/fr/pricing).

## Services par dépôt

Un dépôt exécute jusqu'à **61 services** à la fois. Chaque service obtient sa propre adresse IP privée, et le bloc d'adresses d'un dépôt contient 61 emplacements. Atteindre le plafond signale généralement un problème d'architecture : déplacez les sidecars et les agents de supervision vers un dépôt distinct, ou réduisez le nombre de processus indépendants.

## Dépôts et forks

Il n'y a pas de plafond strict de dépôts par machine. Le disque, la RAM et le CPU décident :

| Ressource | Effet |
|---|---|
| Disque | Chaque dépôt est chiffré et stocké dans le pool du datastore, et tous les dépôts doivent y tenir |
| RAM | Chaque dépôt en marche démarre son propre daemon Docker et ses conteneurs |
| CPU | Les démarrages, sauvegardes et forks en parallèle ajoutent une charge temporaire |

Des machines de 32 Go de RAM et 500 Go de stockage exécutent couramment 100 dépôts ou plus. Les forks n'ont pas de limite non plus. Un fork partage les données inchangées avec sa source, a ses propres adresses et son propre daemon Docker, et n'utilise du disque que pour les données écrites après sa création.

## Datastore et taille des dépôts

Le datastore est un pool de taille fixe créé à la configuration de la machine. Il ne grandit jamais tout seul.

- Le minimum recommandé est de 50 Go, et le maximum est le disque.
- [Agrandissez le pool](/fr/docs/setup-datastore#grow-a-datastore) à la main. Celui créé à la configuration de la machine s'agrandit pendant qu'il est utilisé, un pool local supplémentaire hors ligne.
- Le pool exige un **noyau Linux 6.1 ou plus récent**.

Chaque dépôt a une taille maximale définie à la création, 10 Go par défaut. Modifiez-la à la main avec `rdc repo resize`, ou définissez une [politique de taille automatique](/fr/docs/repositories-storage#automatic-size-policy) pour que la machine l'agrandisse en ligne jusqu'à un plafond explicite. Seuls les dépôts grandissent automatiquement, jamais le pool. Un dépôt n'occupe que ce qui a été écrit, et [`repo trim`](/fr/docs/repositories-storage#reclaim-space-with-trim) rend l'espace libéré au pool. Les quotas peuvent totaliser plus que le pool : surveillez donc le [rapport de santé du stockage](/fr/docs/monitoring#storage-health).

## CLI

| Limite | Valeur |
|---|---|
| Commandes `rdc` simultanées par machine | Illimité ; chacune ouvre sa propre connexion SSH |
| Démarrages de dépôts en parallèle (`repo up --all`) | 3 par défaut, défini avec `--concurrency` |
| Durée de session `rdc` | Aucun délai d'expiration |

## Voir aussi

- [Ports, routes et certificats](/fr/docs/limits-networking)
- [Limites et quota des sauvegardes](/fr/docs/limits-backups)
- [Systèmes pris en charge et limites des points de contrôle](/fr/docs/limits-platform)
- [Prérequis](/fr/docs/requirements)
