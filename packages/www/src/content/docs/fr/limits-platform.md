---
title: Systèmes pris en charge et limites des points de contrôle
description: "Systèmes d'exploitation pris en charge, exigences de noyau et contraintes du point de contrôle et de la restauration."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: fr
sourceHash: "1124f8ffe8c1acd4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Systèmes pris en charge et limites des points de contrôle

Les machines distantes doivent exécuter l'un des systèmes testés en CI ci-dessous et un noyau **6.1 ou plus récent**. La configuration rejette les noyaux plus anciens avec une erreur claire. La liste correspond à [Prérequis](/fr/docs/requirements).

## Systèmes d'exploitation pris en charge

| OS | Version minimale | Noyau par défaut |
|---|---|---|
| Ubuntu | 24.04 LTS (recommandé) | 6.8 |
| Debian | 13 (Trixie) ; 12 fonctionne aussi | 6.12 (6.1 sur Debian 12) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Le noyau 6.1 apporte des améliorations du stockage qui comptent pour les gros datastores, et il est requis pour l'isolation réseau qui sépare les dépôts. Rocky Linux 10 et RHEL 10 ne sont pas pris en charge, car leur noyau d'origine est livré sans un module de stockage dont Rediacc a besoin. Oracle Linux 10 fonctionne parce que son Unbreakable Enterprise Kernel l'inclut.

Les cinq systèmes fournissent les fonctionnalités du noyau dont Rediacc a besoin, dont cgroups v2. Landlock est requis : Rediacc refuse les shells de clé de dépôt et les transferts lorsque la vérification du bac à sable ne le signale pas disponible. Quatre systèmes activent Landlock par défaut. Oracle Linux 10 demande de l'ajouter à la liste `lsm=` du démarrage. Voir [Prérequis](/fr/docs/requirements).

## Limites du point de contrôle et de la restauration

La migration à chaud avec CRIU a ces contraintes :

- **Sur adhésion.** Seuls les conteneurs étiquetés `rediacc.checkpoint=true` font l'objet d'un point de contrôle. Les bases de données et les services sans état démarrent à neuf à la restauration.
- **Noyau.** Linux 6.1 ou plus récent sur les deux machines.
- **Réseau de l'hôte.** Les conteneurs avec des configurations réseau personnalisées ne peuvent pas faire l'objet d'un point de contrôle.
- **Mémoire.** Le point de contrôle est aussi gros que la mémoire résidente du processus. Un processus qui met 4 Go en cache produit un point de contrôle de 4 Go.
- **Connexions TCP.** Les connexions actives ne sont pas conservées. Le processus restauré voit des sockets fermés et doit se reconnecter.
- **Fork à chaud sur la même machine.** `rdc repo fork <name> --tag <tag> --checkpoint` suivi de `rdc repo up` fonctionne pendant que le parent tourne. Les processus restaurés sont redirigés des adresses du parent vers celles du fork, et la première réutilisation d'une connexion TCP restaurée échoue encore.

## Voir aussi

- [Prérequis](/fr/docs/requirements)
- [Limites et quotas](/fr/docs/limits)
