---
title: Limites et quota des sauvegardes
description: Limites de concurrence, de rétention et de quota de stockage des sauvegardes Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: fr
sourceHash: "d244d01bbed443e3"
sourceCommit: "4f1bcdc9d8bc505a9a2973b82207e17ff324fefe"
---

# Limites et quota des sauvegardes

Les sauvegardes sont limitées par des règles de concurrence, par la politique de rétention et par un quota de stockage par abonnement.

## Limites

| Limite | Valeur |
|---|---|
| Instantanés par dépôt | Aucune limite hors quota de stockage. Chaque instantané se restaure indépendamment |
| Instantanés simultanés d'un même dépôt | 1. Une seconde exécution est ignorée, pas mise en file. Relancez-la ensuite |
| Instantanés à froid simultanés | 1 par datastore. Un second `rdc backup snapshot --cold` est refusé immédiatement et n'arrête rien |
| Fréquence des sauvegardes | Aucun intervalle minimal. Plafonnez le débit d'envoi avec `rdc backup strategy set <name> --bwlimit "6M"` |
| Sauvegarde entre machines | Prise en charge. La destination a besoin de suffisamment d'espace de datastore |

## Rétention

Déclarez la rétention avec `rdc backup retention set` et les options `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` ou `--keep-within`. La rétention est appliquée côté serveur. Prévisualisez une politique avec `rdc backup retention preview`. `rdc backup retention clear` supprime la politique, et la valeur par défaut du forfait ou du serveur s'applique à nouveau. Chaque forfait a son propre plafond pour ces valeurs.

## Quota de stockage

Les instantanés vont vers un stockage de chunks hébergé, mesuré par abonnement en **octets physiques uniques stockés** : ce qui est détenu après déduplication. Les instantanés qui partagent des données, et les dépôts d'une même famille de forks, comptent ces données une seule fois. Le quota de chaque forfait figure sur la [page des tarifs](/fr/pricing). Un abonnement peut porter sa propre dérogation : vérifiez donc le chiffre réel :

```bash
rdc backup usage
```

Les comptes enregistrés (gratuits) n'ont pas de stockage hébergé et sauvegardent vers leur propre stockage S3.

Le quota est vérifié avant le déplacement des données. Un instantané qui le dépasserait est refusé lorsque la machine demande à envoyer. Atteindre exactement le quota est permis, et un octet de plus est refusé. Les envois encore en cours comptent comme utilisés. Dépasser le quota ne supprime jamais rien : les nouveaux envois s'arrêtent et les instantanés existants restent.

## Quand un abonnement expire

Le stockage de sauvegarde passe en lecture seule. Les instantanés existants restent lisibles, et aucun nouveau n'est envoyé. Lorsqu'un forfait payant prend fin et que le compte passe au forfait Gratuit, les données sont conservées au moins **30 jours**, puis supprimées. Lorsqu'un abonnement expire sans ce passage, les données sont conservées **60 jours**. Une suspension à elle seule ne supprime rien. Un remboursement sur l'abonnement suspend la suppression.

Les copies de machine à machine faites avec `rdc repo push` n'utilisent pas ce quota. Elles arrivent dans le datastore de destination et sont limitées par son espace libre.

## Voir aussi

- [Destinations de sauvegarde](/fr/docs/backup-destinations)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Limites et quotas](/fr/docs/limits)
