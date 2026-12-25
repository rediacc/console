---
title: "Points de contrôle et historique"
description: "Ce qu'enregistre un point de contrôle, comment lire l'historique et les changements, comment revenir en arrière sur une nouvelle copie, et ce que coûte chaque point de contrôle selon votre forfait."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: fr
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Points de contrôle et historique

Un **point de contrôle** est un état enregistré d'un dépôt entier : l'application, sa base de données et ses fichiers, ensemble. `rdc repo commit` en crée un en un instant, quelle que soit la taille du dépôt, car un point de contrôle partage toutes les données inchangées avec la copie de travail. Les points de contrôle donnent à un opérateur, ou à un agent IA qui travaille pour lui, un historique à lire, un moyen de voir ce qui a changé et une façon sûre de revenir en arrière.

## Ce qu'est un point de contrôle

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

La copie de travail doit être montée, et elle peut être en marche. Le point de contrôle enregistre un message, un auteur, l'heure et son point de contrôle parent : les points de contrôle forment ainsi un historique. La copie de travail continue inchangée. La commande affiche le GUID du point de contrôle et note dans la configuration locale où il se trouve.

Un point de contrôle est en lecture seule. Il ne peut être ni monté ni démarré, et rien ne peut le modifier ensuite : c'est ce qui en fait un point de retour fiable. Pour en exécuter ou en modifier un, récupérez-le dans une nouvelle copie (voir [Revenir en arrière](#go-back)).

## Cohérent après plantage

Le point de contrôle d'une application en marche est cohérent après plantage : il contient ce qu'une coupure de courant soudaine laisserait sur le disque. Les bases de données dotées d'un journal ou d'un write-ahead log (PostgreSQL, MySQL, SQLite et la plupart des autres) se rétablissent à partir de cet état au démarrage suivant, comme après une coupure de courant. Les écritures encore dans la mémoire de l'application ne figurent pas dans le point de contrôle. Pour un état totalement au repos, arrêtez l'application avec `rdc repo down` avant le commit.

## Lire l'historique

```bash
rdc repo log my-app:work
```

`log` liste les points de contrôle qui précèdent une copie de travail, du plus récent au plus ancien, avec le message, l'auteur et l'heure de chacun. Il ne lit que les enregistrements d'historique : il ne déverrouille donc rien et reste rapide, quel que soit le nombre de points de contrôle.

## Voir ce qui a changé

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` liste les fichiers ajoutés, modifiés, supprimés ou renommés entre deux états liés, comme un point de contrôle et la copie de travail, ou deux points de contrôle. Il fonctionne sans lire les données du dépôt : son coût dépend donc de la taille du changement, et non de celle du dépôt. `--content <path>` affiche un diff ligne par ligne d'un fichier texte. Voir [rdc repo diff](/fr/docs/repo-diff) pour toutes les options.

## Revenir en arrière

Revenir en arrière n'écrase jamais rien. `checkout` copie un point de contrôle dans une **nouvelle** copie inscriptible, et la copie de travail comme chaque point de contrôle restent tels quels :

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Le premier argument est un nom de branche de la copie de travail (voir [Noms de branches](#branch-names)) ou, sans `--from`, le GUID complet d'un point de contrôle, tel que l'affichent `rdc repo commit` et `rdc repo log`. Écrit sous la forme `<guid>@<machine>`, il désigne aussi la machine qui détient le point de contrôle. Démarrez la nouvelle copie, vérifiez-la, puis gardez-la ou supprimez-la. Lorsqu'elle doit remplacer la production, `rdc repo promote my-app:rollback-test` en fait le dépôt de production. La promotion est destructrice, puisqu'elle remplace le contenu de la production : elle modifie donc un dépôt grand et demande toujours une approbation, une touche de passkey lorsque la configuration se trouve dans le [stockage de configuration](/fr/docs/config-storage).

## Fusionner

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

La fusion est volontairement grossière. Sans `--resolve`, la cible reprend l'état source entier. Avec `--resolve ours` ou `--resolve theirs`, les fichiers modifiés d'un seul côté viennent de ce côté, et les fichiers modifiés des deux côtés sont repris en entier du côté désigné par l'option. Il n'y a ni fusion ligne par ligne ni marqueurs de conflit. Voir [Fusionner et nettoyer](/fr/docs/repo-branching-merge).

## Nettoyer

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Rien n'est supprimé automatiquement : il n'y a pas de politique de rétention. Un point de contrôle n'occupe du disque que pour les données modifiées après lui, mais cela s'additionne : le stockage augmente donc à chaque point de contrôle jusqu'à l'exécution de `gc`. `gc` supprime les points de contrôle qu'aucun nom de branche ni aucun `HEAD` n'atteint, et seulement avec `--apply`. Il ne touche pas à ce qu'une promotion a remplacé, c'est-à-dire aux entrées étiquetées `pre-promote-`.

## Noms de branches

```bash
rdc repo branch my-app:work --branch before-migration
```

Un nom de branche pointe vers le dernier point de contrôle d'une copie de travail, afin que `checkout` puisse le désigner à la place d'un GUID. Les noms de branches, `HEAD` et l'enregistrement des positions passées vivent dans la configuration locale de la CLI, pas sur la machine, ce qui est la même répartition que celle de git entre les objets et les références. Envoyer un point de contrôle vers une autre machine envoie le point de contrôle, pas ses noms de branches.

## Pour les agents IA

Le [serveur MCP](/fr/docs/ai-agents-mcp) propose les mêmes opérations sous forme d'outils : `repo_commit`, `repo_log`, `repo_diff` et `repo_checkout`. Un agent peut créer un point de contrôle avant une étape risquée, lire ce que son travail a changé et repartir d'un point de contrôle sur une nouvelle copie, sans toucher à la production. La modification d'un dépôt de production reste refusée tant qu'un humain ne l'a pas autorisée ; voir [Sécurité des agents IA](/fr/docs/ai-agents-safety).

## Ce que coûte un point de contrôle

Chaque point de contrôle est un nouveau dépôt avec sa propre licence, tout comme chaque checkout.

- **Avec un compte** (forfait Gratuit ou forfait payant), chaque point de contrôle et chaque checkout utilise une mise en place de serveur du quota mensuel du forfait. Les [limites des forfaits](/fr/docs/subscription-licensing) indiquent le nombre de mises en place par mois. Un point de contrôle utilise exactement une mise en place, et le renouvellement ultérieur de sa licence n'en utilise aucune.
- **Les points de contrôle ne comptent pas dans la limite de dépôts.** La limite ne compte que les dépôts d'origine : un long historique ne fait donc jamais dépasser le forfait.
- **Sans compte** (la Licence gratuite), chaque point de contrôle et chaque checkout utilise l'une des 3 licences gratuites qu'une machine peut détenir à la fois, chacune valable 48 heures.

Un plus grand nombre de points de contrôle est une bonne raison de passer à un forfait payant : le quota de mises en place plus élevé couvre des points de contrôle fréquents, par exemple un avant chaque exécution d'agent.

**Voir aussi :** [Branches à la manière de Git](/fr/docs/repo-branching), [rdc repo diff](/fr/docs/repo-diff), [Tutoriel sur les branches](/fr/docs/tutorial-branching), [Sécurité des agents IA](/fr/docs/ai-agents-safety).
