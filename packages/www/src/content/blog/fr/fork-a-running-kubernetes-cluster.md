---
title: "Forker un cluster Kubernetes en production en 46 secondes"
description: "Rediacc sait désormais forker ou déplacer un cluster Kubernetes entier en fonctionnement, données comprises, vers une autre machine ou un autre datacenter, avec une courte bascule. Les mesures sont dans l'article."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: fr
sourceHash: "938672617cc75eef"
sourceCommit: c8a8908f7412252e302fe5280980c35d5cae82da
translatedFrom: en
---

> **En bref.** Rediacc peut désormais forker ou déplacer un cluster Kubernetes entier en fonctionnement, données comprises, vers une autre machine ou un autre datacenter. Dans notre laboratoire de test KVM, le fork d'un cluster à 2 nœuds a pris environ 46 secondes. Une migration entre machines a eu une bascule d'environ 16 secondes. Ce n'est pas du zéro interruption, et nous ne l'appellerons pas ainsi. C'est une bascule courte et mesurée. Personne d'autre ne propose cela.

## L'histoire du fichier unique, jusqu'ici

Rediacc repose depuis toujours sur une idée centrale. Tout le système tient dans un seul fichier : applications, bases de données et réglages ensemble. On copie le fichier, on obtient un deuxième système. On déplace le fichier, le système suit.

Jusqu'à présent, cette histoire s'arrêtait à une machine. Un dépôt était un déploiement Docker sur un seul hôte. De la portabilité verticale, en quelque sorte.

## Ce qui est livré

Aujourd'hui, la même histoire fonctionne un niveau au-dessus. Rediacc sait désormais traiter un cluster comme un ensemble de fichiers : les images des nœuds plus chaque volume persistant. Le cluster entier, en fonctionnement, peut donc être forké ou déplacé, comme un simple dépôt a toujours pu l'être.

Le modèle mental ne change pas. Une application Kubernetes n'est qu'un namespace dans le cluster. On la forke comme n'importe quel dépôt. Le cluster est le conteneur, le namespace est le dépôt.

## Le point fort : forker ou déplacer le cluster entier

```bash
# Cloner un cluster entier, avec les données de ses dépôts, dans un nouveau cluster
rdc cluster fork prod --to spare --tag staging

# Déplacer un cluster entier, avec les données de ses dépôts, vers une autre machine ou un autre datacenter
rdc cluster migrate prod --to spare
```

Les chiffres réels, mesurés de bout en bout dans le laboratoire KVM :

| Opération | Ce qu'elle fait | Mesuré |
|---|---|---|
| Fork de namespace | Clone sur place le namespace d'un dépôt et ses PV | ~1 à 5 s |
| Fork d'une image RBD | Clone copy-on-write d'un PV adossé à Ceph | ~5 s |
| Fork d'un cluster complet à 2 nœuds | Drain, reflink du plan de contrôle et de l'agent, réécriture de l'identité avec les nouvelles IP, parent intact | ~46 s |
| Migration de cluster entre machines | Pré-copie à chaud puis bascule par arrêt et redémarrage | ~16 s de bascule |

Le fork laisse le parent en fonctionnement et intact. La migration pré-copie pendant que le cluster continue de servir, puis s'arrête, envoie le dernier delta et redémarre sur la destination. La bascule, ce sont ces 16 secondes.

## Pourquoi personne d'autre ne le propose

Nous avons vérifié avant d'avancer cette affirmation.

- Velero et Kasten K10 sauvegardent un cluster et le restaurent ailleurs. C'est de l'arrêt puis de la restauration. De bons outils, un autre métier.
- `clusterctl move` de Cluster API déplace la définition du cluster. La forme se déplace, pas les données.
- La mise en miroir Ceph RBD réplique les volumes vers un second cluster, de façon asynchrone. C'est de la reprise après sinistre pour les données, pas un déplacement du cluster.

Aucun ne forke un cluster en fonctionnement avec ses données. C'est le vide que cette version comble.

## Gardez votre Kubernetes

Ce n'est pas un nouveau Kubernetes. Rediacc exécute k3s pour vous, ou se connecte à un cluster existant avec votre propre kubeconfig. Les volumes passent par ceph-csi RBD. Vos manifestes restent les vôtres.

Le provisionnement ne dépend pas du fournisseur. Il fonctionne sur vos propres hôtes KVM, ou sur des clouds comme Linode avec des VLAN privés. Les pools de nœuds séparent les nœuds Ceph, gourmands en disque, des nœuds Kubernetes, gourmands en CPU, si bien que chaque côté évolue à son rythme.

## Les contraintes, énoncées clairement

Trois points méritent d'être posés noir sur blanc.

Pendant la bascule d'une migration, les charges de travail redémarrent sur la destination. Ce n'est pas de la migration à chaud et nous ne la vendons pas comme telle.

La cohérence par défaut est de type crash : la même sémantique qu'une coupure de courant. Des copies cohérentes au niveau applicatif sont possibles lorsque les systèmes de fichiers de la charge sont gelés pendant la copie.

Les chiffres ci-dessus viennent de notre laboratoire KVM, sur un cluster à 2 nœuds. Votre matériel et la taille de votre cluster les modifieront. L'allure générale tient, car les copies sont en copy-on-write, mais mesurez sur votre propre matériel avant de promettre quoi que ce soit à votre équipe.

## À essayer

Le guide complet, avec le modèle d'objets et la disposition du stockage, se trouve dans la [documentation Kubernetes](/fr/docs/kubernetes). Si vous utilisez déjà Rediacc, mettez à jour la CLI et commencez par un fork de namespace. Cela prend quelques secondes, et c'est la même logique à tous les niveaux.
