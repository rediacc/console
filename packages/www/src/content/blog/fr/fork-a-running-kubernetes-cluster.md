---
title: "Forker un cluster Kubernetes en fonctionnement, données comprises"
description: "Copiez un cluster Kubernetes entier en fonctionnement, avec ses données, pour une répétition, ou déplacez-le vers une autre machine avec une courte bascule. Chiffres mesurés à l'appui."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: fr
audience: "Les équipes plateforme qui font tourner des applications avec état sur Kubernetes et ont besoin de copies de test réalistes ou d'un moyen de déplacer leurs clusters"
readerProblem: "Tester une mise à jour ou déplacer un cluster oblige à le reconstruire à partir des sauvegardes, ce qui prend des heures et laisse quand même de côté les données vivantes."
benefit: "Une copie complète du cluster en fonctionnement, données comprises, en 85 secondes environ sur un seul nœud, pendant que l'original continue de servir."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "c2625d2748bf8021"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> Mis à jour le 2026-12-13 : chiffres remesurés sur l'architecture actuelle.

> **En bref.** Les équipes plateforme qui font tourner des applications avec état sur Kubernetes disposent rarement d'une copie réaliste de la production pour leurs tests, et déplacer un cluster implique généralement un long arrêt suivi d'une restauration. Rediacc forke un cluster entier en fonctionnement, données comprises, en 85 secondes environ sur un seul nœud, et dans notre laboratoire de test l'original a répondu à 4941 sondes de santé sur 4943 (99,96 %) pendant la copie.

## Le problème

Une mise à jour de Kubernetes, un changement de stockage ou un déploiement risqué mérite une répétition sur le vrai système. En pratique, la répétition se fait sur un cluster de préproduction qui a dérivé : d'autres données, d'autres volumes, la configuration du trimestre dernier. Reconstruire une copie fidèle à partir des sauvegardes prend des heures, et la copie est déjà périmée quand elle démarre.

Déplacer un cluster vers une autre machine pose le même problème. La méthode habituelle consiste à sauvegarder, arrêter, restaurer ailleurs et espérer que rien n'a été oublié.

## Ce qui change

- **Une répétition sur le vrai cluster.** Une seule commande crée un cluster distinct avec les mêmes applications, les mêmes réglages et les mêmes données de volumes, et l'original continue de tourner.
- **Un déplacement avec une bascule courte et mesurée.** Les charges de travail s'arrêtent brièvement et redémarrent sur la destination, avec leurs données.
- **Le même modèle que pour une application seule.** Une application Kubernetes est un namespace dans le cluster et se forke comme n'importe quel dépôt. Le cluster contient les namespaces ; chaque namespace est un dépôt.

En une phrase : Rediacc traite les disques des nœuds du cluster et chaque volume persistant comme un seul ensemble qu'il peut copier ou déplacer. La [documentation Kubernetes](/fr/docs/kubernetes) décrit le modèle.

## À quoi cela ressemble

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine on the same Ceph storage
rdc cluster migrate prod --to server-2
```

Ce n'est pas un nouveau Kubernetes. Rediacc fait tourner k3s pour l'équipe, ou se connecte à un cluster existant avec son propre kubeconfig, et les manifestes restent inchangés. Il fonctionne sur les propres hôtes KVM de l'équipe ou sur des clouds comme Linode avec des VLAN privés, et les pools de nœuds séparent les nœuds orientés stockage des nœuds orientés calcul, pour que chaque côté évolue indépendamment.

## Preuves

Mesures de bout en bout dans notre laboratoire de test KVM :

| Opération | Résultat | Mesuré |
|---|---|---|
| Fork d'un cluster entier, un seul nœud | Un cluster distinct avec sa propre identité ; l'original continue de servir | ~85 s |
| Fork d'un cluster entier, plusieurs nœuds | Idem, sur plusieurs nœuds | 125 à 161 s |
| Sondes de santé sur l'original pendant le fork | Réponses reçues | 4941 sur 4943 (99,96 %) |
| Déplacement du cluster vers une autre machine sur le même stockage Ceph | Interruption selon le décompte de l'orchestrateur | 21,6 s |
| Même déplacement, compté du début à la fin | Inclut la libération des volumes sur la source | 53 à 56 s |

C'est le chiffre le plus long qu'il faut retenir pour planifier un déplacement.

Les outils de sauvegarde comme Velero et Kasten K10 sauvegardent un cluster et le restaurent dans un autre. La commande `clusterctl move` de Cluster API déplace la définition du cluster, pas ses données. La réplication Ceph RBD copie les volumes vers un second cluster pour la reprise après sinistre, ce qui ne déplace pas le cluster. Un fork de cluster laisse l'original tourner et emporte ses données.

## Limites

- **Un déplacement implique une interruption.** Les charges de travail redémarrent sur la destination pendant la bascule. Ce n'est pas une migration à chaud, et l'interruption indiquée ci-dessus est bien réelle.
- **Les copies sont cohérentes comme après un crash.** Un fork ou un déplacement conserve le même état qu'après une coupure de courant. Les bases de données récupèrent comme après une coupure de courant ; une application qui a besoin d'un arrêt propre doit donc être arrêtée au préalable ou vider ses écritures.
- **Les chiffres de laboratoire restent des chiffres de laboratoire.** D'autres matériels et d'autres tailles de cluster les feront varier. Mesurez sur votre propre matériel avant de promettre une fenêtre de maintenance à qui que ce soit.
- **Un déplacement reste sur un même stockage Ceph.** Le chiffre de 21,6 s concerne un déplacement entre machines qui le partagent. Le déplacement vers un cluster sur un autre stockage Ceph est expérimental.

## Prochaine étape

Le guide complet se trouve dans la [documentation Kubernetes](/fr/docs/kubernetes). Les équipes qui utilisent déjà Rediacc peuvent mettre à jour la CLI et commencer par le fork d'un namespace.
