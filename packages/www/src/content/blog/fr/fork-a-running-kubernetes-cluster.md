---
title: "Forker un cluster Kubernetes en production, données comprises"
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
sourceHash: "5c93cc464bff1b4e"
sourceCommit: 93783ca630fde28333ebf98e04f8cd52136233ce
translatedFrom: en
---

> Mis à jour le 2026-12-13 : chiffres remesurés sur l'architecture actuelle.

> **En bref.** Rediacc peut désormais forker ou déplacer un cluster Kubernetes entier en fonctionnement, données comprises, vers une autre machine ou un autre datacenter. Dans notre laboratoire de test KVM, le fork d'un cluster a pris environ 85 secondes sur un seul nœud et de 125 à 161 secondes sur plusieurs nœuds, et le parent a continué de servir : 4941 sondes de santé sur 4943 ont reçu une réponse (99,96 %). Une migration au sein du même Ceph a eu une bascule de 21,6 secondes, ou de 53 à 56 secondes comptées de bout en bout. Ce n'est pas du zéro interruption, et nous ne l'appellerons pas ainsi. C'est une bascule courte et mesurée. Personne d'autre ne propose cela.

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
| Snapshot de groupe Ceph | Snapshot copy-on-write des volumes du cluster, le parent continue de servir | 1,2 à 8,7 s |
| Fork de datastore | Clone copy-on-write d'un datastore | 0,3 à 10,5 s |
| Fork d'un cluster complet | Snapshot de groupe, identité neuve pour le fork, parent intact | ~85 s avec un nœud, 125 à 161 s avec plusieurs |
| Migration de cluster au sein du même Ceph | Remappage verrouillé sans aucun octet copié, puis redémarrage sur la destination | 21,6 s de bascule, 53 à 56 s de bout en bout |

Le fork laisse le parent en fonctionnement et intact. La migration pré-copie pendant que le cluster continue de servir, puis s'arrête, envoie le dernier delta et redémarre sur la destination. Sur le même Ceph, la bascule a mesuré 21,6 secondes selon le décompte de l'orchestrateur, et de 53 à 56 secondes lorsque le démontage des volumes côté nœuds est compté dans la fenêtre. Le chiffre le plus long est le plus honnête pour planifier.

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

Les chiffres ci-dessus viennent de notre laboratoire KVM. Un autre matériel et d'autres tailles de cluster les modifieront. L'allure générale tient, car les copies sont en copy-on-write, mais chaque équipe devrait mesurer sur son propre matériel avant de promettre quoi que ce soit.

## À essayer

Le guide complet, avec le modèle d'objets et la disposition du stockage, se trouve dans la [documentation Kubernetes](/fr/docs/kubernetes). Les équipes qui utilisent déjà Rediacc peuvent mettre à jour la CLI et commencer par un fork de namespace. C'est la même logique à tous les niveaux.
