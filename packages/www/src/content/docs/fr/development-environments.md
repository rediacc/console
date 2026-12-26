---
title: Des environnements de développement prêts en quelques secondes
description: "Forkez un dépôt de production en un environnement de développement isolé et jetable en quelques secondes, avec les mêmes données et les mêmes services."
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: fr
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Des environnements de développement prêts en quelques secondes

Les environnements de préproduction s'écartent de la production à cause de modifications manuelles, de versions qui ne correspondent pas et de données périmées. Un [fork](/fr/docs/repositories) évite cela : c'est une copie d'un dépôt qui partage les données inchangées avec sa source, de sorte que l'environnement démarre en quelques secondes avec les vraies données et les vraies définitions de services, et n'occupe presque aucun disque supplémentaire tant qu'il ne diverge pas.

> Cette page décrit un cas d'usage, pas une étude de cas client.

## Ce qu'un fork apporte à un développeur

- **Parité avec la production.** Le fork contient les fichiers, les bases de données et les définitions compose du parent au moment du fork.
- **Rapidité.** Le fork prend à peu près le même temps pour un dépôt de 1 Go et de 100 Go. `--up` monte et démarre les services dans la même étape.
- **Isolation.** Le fork a son propre daemon Docker et ses propres adresses privées. Le travail qui y est fait ne peut pas toucher le parent.
- **Faible coût.** Les blocs partagés ne sont stockés qu'une fois : seules les modifications prennent de la place.
- **Identifiants à l'abri.** Les [secrets de dépôt](/fr/docs/repositories-secrets) ne sont pas copiés dans les forks : une copie de développement ne peut donc pas agir comme le principal de production auprès de services externes.

Les identifiants écrits dans des fichiers à l'intérieur du dépôt sont copiés avec les données. Voir [Ce que Rediacc n'isole pas](/fr/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Créer et supprimer un environnement

1. Forkez le dépôt et démarrez-le :

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Lisez les routes du proxy dans la sortie, ou exécutez `rdc machine status server-1 --containers`. Les routes d'un fork se trouvent sous le sous-domaine du parent, par exemple `api-fork-feature-x.my-app.server-1.example.com`.
3. Travaillez dans le fork. `rdc repo diff my-app:feature-x` montre quels fichiers ont changé.
4. Supprimez-le une fois terminé :

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Les mêmes commandes s'exécutent depuis un script ou une tâche de CI, puisque `rdc` est un outil en ligne de commande. Ajoutez `--no-wait` à `--up` lorsque l'étape suivante n'a pas besoin que les services soient prêts.

## Conserver un état qui vaut la peine

Un fork qui s'avère utile peut être figé en un commit nommé et récupéré plus tard. Voir [Branches à la manière de Git](/fr/docs/repo-branching).

## Voir aussi

- [Dépôts](/fr/docs/repositories)
- [Branches à la manière de Git](/fr/docs/repo-branching)
- [rdc repo diff](/fr/docs/repo-diff)
- [Récupération par voyage dans le temps](/fr/docs/time-travel-recovery)
- [Mises à niveau sans risque](/fr/docs/risk-free-upgrades)
