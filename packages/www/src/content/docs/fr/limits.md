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
sourceHash: "4a1b5b7646a2f200"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Limites et quotas

Cette page rassemble les limites qui façonnent un déploiement. Trois sont strictes et ne bougent pas avec le matériel : 61 services par dépôt, un noyau Linux 6.1 minimum et le plafond de Let's Encrypt sur les certificats par domaine. Tout le reste est souple et grandit avec la machine. Les valeurs qui dépendent de l'offre (taille des dépôts, utilisateurs, dépôts, stockage de sauvegarde hébergé) figurent sur la [page des tarifs](/fr/pricing).

## Services par dépôt

Un dépôt exécute jusqu'à **61 services** à la fois. Chaque service obtient sa propre adresse IP privée, et le bloc d'adresses d'un dépôt contient 61 emplacements. Atteindre le plafond signale généralement un problème d'architecture : déplacez les sidecars et les agents de supervision vers un dépôt distinct, ou réduisez le nombre de processus indépendants.

## Dépôts et forks

Il n'y a pas de plafond strict de dépôts par machine. Le disque, la RAM et le CPU décident :

| Ressource | Effet |
|---|---|
| Disque | Chaque dépôt est une image disque chiffrée, et toutes les images doivent tenir dans le pool du datastore |
| RAM | Chaque dépôt en marche démarre son propre daemon Docker et ses conteneurs |
| CPU | Les démarrages, sauvegardes et forks en parallèle ajoutent une charge temporaire |

Des machines de 32 Go de RAM et 500 Go de stockage exécutent couramment 100 dépôts ou plus. Les forks n'ont pas de limite non plus. Un fork est un clone en copie sur écriture avec son propre stockage, ses propres adresses et son propre daemon Docker, et il n'utilise du disque que pour les données écrites après sa création.

## Datastore et taille des dépôts

Le datastore est un pool de taille fixe créé à la configuration de la machine. Il ne grandit jamais tout seul.

- Le minimum recommandé est de 50 Go, et le maximum est le disque.
- Redimensionnez le pool avec `rdc datastore resize` après avoir démonté tous les dépôts.
- Le pool utilise BTRFS et exige un **noyau Linux 6.1 ou plus récent**.

Chaque dépôt a une taille maximale définie à la création, 10 Go par défaut. Modifiez-la à la main avec `rdc repo resize`, ou définissez une [politique de taille automatique](/fr/docs/repositories-storage#automatic-size-policy) pour que la machine l'agrandisse en ligne jusqu'à un plafond explicite. Seuls les dépôts grandissent automatiquement, jamais le pool. Les images creuses n'occupent que ce qui a été écrit, et [`repo trim`](/fr/docs/repositories-storage#reclaim-space-with-trim) rend l'espace libéré au pool. Les quotas peuvent totaliser plus que le pool : surveillez donc le [rapport de santé du stockage](/fr/docs/monitoring#storage-health).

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
