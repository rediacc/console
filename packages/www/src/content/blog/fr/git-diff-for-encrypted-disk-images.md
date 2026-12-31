---
title: "Voir ce qu'un agent IA ou un collègue a modifié dans une application en production, avant de l'accepter"
description: "rdc repo diff liste chaque fichier modifié par un fork, dans la grammaire de git status, pour qu'un changement sur une application en production soit relu avant d'y arriver."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: fr
audience: "Les équipes qui laissent des agents IA ou des collègues modifier des copies de la production et doivent relire le résultat avant sa mise en ligne"
readerProblem: "Après qu'un agent ou un collègue a travaillé sur une copie d'une application en production, personne ne peut dire exactement quels fichiers, réglages ou données ont changé."
benefit: "Une liste de fichiers à la manière de git, couvrant tout ce qu'un fork a modifié, pour un coût qui dépend de la taille du changement et non de celle de l'application."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **En bref.** Les équipes qui laissent un agent IA ou un collègue travailler sur une copie de la production se retrouvent toutes, à la fin, face à la même question : qu'est-ce qui a changé, exactement ? `rdc repo diff` y répond avec la liste de fichiers que les utilisateurs de git savent déjà lire (A, M, D, R), et son coût suit le changement : une application de 1 Go et une autre de 100 Go avec les mêmes modifications prennent le même temps.

## Le problème

Le fork d'une application en fonctionnement est l'endroit sûr pour un changement risqué : un agent IA essaie un correctif, un collègue teste une mise à jour, une restauration arrive pour vérification. Le plus difficile vient après. Avant que quoi que ce soit ne retourne en production, quelqu'un doit savoir ce que ce travail a touché.

Sans diff, les options sont médiocres. Monter les deux copies et comparer chaque fichier à la main, ce qui prend de plus en plus de temps à mesure que l'application grossit. Se fier au résumé de l'agent lui-même, qui est une affirmation, pas une preuve. Ou sauter la relecture et promouvoir, et c'est ainsi qu'un « petit correctif » embarque une configuration modifiée que personne n'a vue.

## Ce qui change

- **Une étape de relecture pour l'infrastructure en fonctionnement.** Le fork est la branche ; le diff est la relecture. L'ensemble des changements est visible avant d'être accepté.
- **Une sortie familière.** Les fichiers ajoutés, modifiés, supprimés et renommés dans la grammaire de `git status --short`, avec sur demande la taille par fichier et les diffs texte.
- **Le coût suit le changement.** La commande compare ce que les deux copies ne partagent pas ; un petit changement sur une grosse application reste donc rapide.
- **Sans risque, où que ce soit.** Le diff est en lecture seule et s'exécute sur la machine qui héberge les deux copies.

La [référence de repo diff](/fr/docs/repo-diff) détaille toutes les options.

## À quoi cela ressemble

Un agent a forké l'application `orders`, appliqué un correctif dans le fork, puis s'est arrêté. La relecture commence par une seule commande :

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Pour l'agent lui-même, le même résultat en JSON, afin qu'il puisse présenter son propre ensemble de changements avant de demander une validation :

```bash
rdc repo diff orders:fix-checkout -o json
```

D'autres vues servent la même relecture :

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Relecture d'un agent

Un agent qui montre son diff avant de promouvoir est un agent qu'une équipe peut laisser approcher la production. L'étendue des dégâts possibles se vérifie au lieu de s'affirmer. Un relecteur lit la liste, ouvre les diffs texte qui comptent, puis approuve ou supprime le fork.

### Répétition de restauration

La même commande vérifie une restauration sans toucher à la production. Restaurez une sauvegarde dans une copie séparée, puis comparez-la à l'application en production. La liste montre si la restauration a bien ramené l'ensemble de fichiers attendu et ce qui a évolué depuis la sauvegarde. Pour vérifier régulièrement qu'une sauvegarde se restaure tout court, `rdc backup verify orders --restore-test` fait l'aller-retour et supprime la copie ([vérifier les sauvegardes](/fr/docs/backup-restore-verify)).

## Preuves

- **La taille ne détermine pas le temps.** Le coût suit le nombre de blocs modifiés : un dépôt de 1 Go et un dépôt de 100 Go avec les mêmes modifications prennent le même temps ([référence de repo diff](/fr/docs/repo-diff)).
- **Un fichier dans un dépôt de 1 Go.** La sortie ci-dessus provient d'une exécution réelle sur un dépôt de test de 1 Go (renommé `orders` ici) avec un seul fichier modifié. Le diff a signalé exactement ce fichier.
- **Précis par défaut.** Chaque fichier signalé comme modifié est confirmé en comparant son contenu des deux côtés. `--fast` saute cette confirmation quand la vitesse compte plus qu'un faux positif occasionnel.

## Limites

- **Uniquement entre copies apparentées.** Les deux côtés doivent avoir un ancêtre commun, comme un fork et son parent. Deux dépôts sans lien ne peuvent pas être comparés, de même qu'un `git diff` entre deux historiques sans rapport n'a guère de sens.
- **Diffs texte uniquement.** `--content` affiche un diff unifié pour les fichiers texte. Les fichiers binaires renvoient `Binary files differ`.
- **Les renommages suivent l'identité du fichier.** Un fichier supprimé puis recréé sous un nouveau nom apparaît comme une suppression et un ajout, pas comme un renommage.
- **Une forte activité d'écriture le ralentit.** Un système de fichiers qui a subi beaucoup d'écritures aléatoires prend plus de temps à analyser, quelques secondes au lieu de quelques millisecondes, même si peu d'octets ont changé. Cela reste indépendant de la taille de l'application.

## Prochaine étape

Forkez une application, modifiez un fichier et lancez le diff en suivant la [référence de repo diff](/fr/docs/repo-diff).
