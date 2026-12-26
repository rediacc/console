---
title: Systèmes pris en charge et limites des points de contrôle
description: "Systèmes d'exploitation pris en charge et exigences de noyau."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: fr
sourceHash: "3d91bf5fb2f17272"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Systèmes pris en charge et limites des points de contrôle

Les machines distantes doivent exécuter l'un des systèmes testés en CI ci-dessous et un noyau **6.1 ou plus récent**. La configuration rejette les noyaux plus anciens avec une erreur claire. La liste correspond à [Prérequis](/fr/docs/requirements).

## Systèmes d'exploitation pris en charge

| OS | Version minimale | Noyau par défaut |
|---|---|---|
| Ubuntu | 24.04 LTS (recommandé) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Le noyau 6.1 apporte des améliorations du stockage qui comptent pour les gros datastores, et il est requis pour l'isolation réseau qui sépare les dépôts. Rocky Linux 10 et RHEL 10 ne sont pas pris en charge, car leur noyau d'origine est livré sans un module de stockage dont Rediacc a besoin. Oracle Linux 10 fonctionne parce que son Unbreakable Enterprise Kernel l'inclut.

Les cinq systèmes fournissent les fonctionnalités du noyau dont Rediacc a besoin, dont cgroups v2. Landlock est requis : Rediacc refuse les shells de clé de dépôt et les transferts lorsque la vérification du bac à sable ne le signale pas disponible. Quatre systèmes activent Landlock par défaut. Oracle Linux 10 demande de l'ajouter à la liste `lsm=` du démarrage. Voir [Prérequis](/fr/docs/requirements).

## Limites du point de contrôle et de la restauration

`--checkpoint` n'est pas accepté dans cette version. L'application démarre à partir de son disque. Ce que l'option exigeait jusqu'à présent est décrit dans [Règles de la migration à chaud](/fr/docs/rules-of-rediacc-criu).

## Voir aussi

- [Prérequis](/fr/docs/requirements)
- [Limites et quotas](/fr/docs/limits)
