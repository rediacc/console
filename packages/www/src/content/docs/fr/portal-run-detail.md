---
title: Détails d'exécution du portail
description: La page d'une exécution, avec son état, son auteur, sa durée, ses étapes et sa sortie, ainsi que les boutons Relancer et Lancer maintenant.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: fr
sourceHash: "b631255504a41703"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Détails d'exécution du portail

Chaque exécution enregistrée a sa page à l'adresse **/account/console/runs/:runId**, que l'on atteint par le lien **Détails du job** d'une ligne de [Exécutions](/fr/docs/portal-runs). Son titre se lit « commande sur machine », avec l'identifiant de l'exécution en petits caractères dessous.

## Configuration verrouillée

La sortie d'une exécution est chiffrée avec la clé de configuration de l'organisation. Tant que la configuration est verrouillée, la page n'affiche qu'un cadenas et **Déverrouillez pour voir cette exécution**, avec l'invite de déverrouillage. Rien de l'exécution n'est lu ni dessiné avant le déverrouillage, car même la commande et l'état révéleraient ce qui a tourné.

## Faits et étapes

Une fois déverrouillée, une carte liste :

- **État**, en texte et en badge.
- **Lancée par**, l'utilisateur connecté ou un collègue.
- **Début**, à l'heure locale du navigateur.
- **Durée**, ou **En cours** tant que l'exécution se poursuit.
- **Code d'erreur**, pour une exécution échouée.

Une exécution qui a signalé des étapes chronométrées ajoute une carte **Étapes** avec le temps pris par chacune.

## Sortie

La carte **Sortie** affiche les 8 derniers Ko de ce que l'exécution a imprimé. Quand la sortie était plus longue, une ligne précise que seuls les 8 derniers Ko sont affichés. Une exécution qui n'a rien imprimé indique **Aucune sortie n'a été enregistrée.**, et une sortie impossible à ouvrir avec la clé actuelle le signale en rouge.

## Tâche en direct

Une exécution détachée encore en vol ajoute une section **Tâche en direct** qui suit la tâche sur sa machine, avec ses étapes et son journal. Une exécution terminée n'interroge jamais l'exécuteur, de sorte qu'une machine qui ne connaît plus la tâche ne peut pas transformer une réponse enregistrée en erreur.

## Relancer et Lancer maintenant

**Relancer** saisit la ligne de commande enregistrée dans le Terminal sans rien exécuter, si bien que toutes les vérifications habituelles s'appliquent quand on appuie sur Entrée. Les options que le masquage des secrets a retirées restent vides et sont nommées sous **À saisir de nouveau**, et les options que cette version n'a plus sont écartées et nommées elles aussi. Le bouton attend que l'exécution ait répondu, et il est désactivé, avec la raison, quand la commande n'existe plus.

**Lancer maintenant** n'apparaît qu'à l'auteur de l'exécution, et seulement pour une commande non destructive qui n'avait aucun argument masqué. Un clic soumet les arguments enregistrés et ouvre la page de la nouvelle exécution. Pour une exécution lancée par l'assistant, **Ouvrir la conversation** est proposé à la place.

## Exécutions indisponibles

Une exécution purgée après 30 jours, qui n'a jamais existé ou qui appartient à une équipe que le lecteur ne peut pas voir reçoit une seule page neutre : **Cette exécution n'est pas disponible. Les exécutions sont conservées 30 jours.** avec un lien de retour vers Exécutions. La réponse est la même dans chaque cas, elle ne révèle donc rien des exécutions d'une autre équipe. Une lecture qui échoue pour une autre raison affiche une phrase et **Recharger**, qui ne fait que relire.
