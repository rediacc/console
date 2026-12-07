---
title: Exécutions du portail
description: La page Exécutions, avec toutes les commandes lancées sur les machines de l'organisation, les puces de filtre, la barre des étapes et le lien vers le détail de chaque exécution.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: fr
sourceHash: "b93a538922a4ffca"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Exécutions du portail

Exécutions est l'historique des commandes, à l'adresse **/account/console/runs**. Chaque commande lancée par l'exécuteur de l'organisation laisse une ligne, si bien que la page n'a besoin d'aucune machine nommée. Une exécution échouée et une exécution terminée aussitôt figurent dans la liste comme toutes les autres.

## Puces de filtre

Quatre puces restreignent la liste. Une seule est active à la fois, et en changer repart de l'exécution la plus récente :

- La première puce liste les exécutions lancées par l'utilisateur connecté. Elle est sélectionnée à l'arrivée.
- **Équipe** liste les exécutions de l'équipe de l'utilisateur.
- **En cours** liste les exécutions encore en vol.
- **Échouées** liste les exécutions qui se sont terminées en échec.

Le champ de texte au-dessus du tableau filtre les lignes chargées par commande, machine ou dépôt.

## La liste des exécutions

Les lignes arrivent de la plus récente à la plus ancienne, par pages de 25, 50 ou 100, que l'on parcourt avec **Précédent** et **Suivant**. La page n'affiche pas de total, car compter toutes les exécutions de l'organisation coûterait plus cher que la liste ne vaut. La page courante est relue toutes les quelques secondes, ce qui permet à une ligne en cours de suivre l'exécuteur sans rechargement.

Chaque ligne affiche :

- **Commande**, le chemin de la commande, par exemple une exécution de `repo up`.
- **Machine**, celle sur laquelle elle a tourné, vide pour une exécution qui n'en nommait aucune.
- **État**, sous forme de badge : En cours, Détachée, Réussie, Avertissements, Échouée, Annulée ou Perdue. Perdue signifie que l'exécuteur a cessé de signaler l'exécution, donc que son issue est inconnue.
- **Démarré**, en temps relatif.
- **Étapes**, une barre empilée pour une exécution qui a signalé des étapes chronométrées. Son ouverture liste les étapes de la plus lente à la plus rapide.
- **Détails du job**, un lien vers la [page propre de l'exécution](/fr/docs/portal-run-detail).

Quand aucune exécution ne correspond à la puce et au texte, le tableau l'indique au lieu d'afficher des lignes. Les exécutions sont conservées 30 jours puis purgées, l'historique plus ancien n'est donc pas listé.
