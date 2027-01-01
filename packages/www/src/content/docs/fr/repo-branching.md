---
title: "Branches à la manière de Git"
description: "Traitez les forks comme des commits git : figez un fork en commit immuable, nommez des branches, récupérez des commits dans des forks inscriptibles et parcourez l'historique."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: fr
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Branches à la manière de Git

Rediacc transforme les forks instantanés en un historique à la manière de Git. Un **commit** est un fork figé, stable octet pour octet, qui refuse de se monter. Une **branche** est un nom qui pointe vers un commit. `rdc repo checkout` transforme de nouveau un commit en fork inscriptible, et `rdc repo merge` combine deux lignes d'historique.

La machine détient les commits. La configuration locale de la CLI détient les noms de branches, `HEAD` et le reflog, ce qui est la même répartition que celle de git entre les objets et les références.

## Quand l'utiliser

- Figer un fork qui vaut la peine d'être gardé, comme le résultat d'une exécution d'agent IA dans un fork de la production, et lui donner un nom.
- Faire un commit avant une migration risquée pour obtenir un point de retour qui ne peut pas changer.
- Comparer deux commits quelconques avec [`rdc repo diff`](/fr/docs/repo-diff).
- Fusionner une ligne de travail relue avec [`rdc repo merge`](/fr/docs/repo-branching-merge).

Un simple `rdc repo fork` suffit pour une copie jetable. Les commits sont utiles lorsqu'un état vaut d'être nommé ou livré.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Le fork doit être monté. Le commit enregistre le message, l'auteur, l'heure et le parent, et le fork de travail continue inchangé. Faire un commit d'un dépôt immuable est refusé : récupérez-le d'abord dans un fork inscriptible.

## Branche

```bash
rdc repo branch my-app:work --branch staging
```

Cela n'enregistre qu'un nom dans la configuration locale. Le fork a besoin d'au moins un commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

La première forme récupère un commit par son GUID complet, que `rdc repo commit` affiche. Un GUID abrégé est introuvable. Avec `--from`, le premier argument est un nom de branche de ce fork de travail. Le checkout est quasi instantané quelle que soit la taille du dépôt.

## Parcourir l'historique

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` lit la chaîne des parents enregistrée au moment du commit sans rien monter, du plus récent au plus ancien. Le résultat JSON contient `success`, `start` et un tableau `entries`. Chaque entrée a `guid`, `parent`, `immutable` et, lorsqu'ils sont définis, `message`, `author` et `committed_at`.

## Forks immuables

`rdc repo fork --immutable` crée un fork figé en une seule étape, sans commit distinct. C'est utile comme base qui doit être identique sur deux machines pour le [transfert delta](/fr/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Limites

- Les noms de branches, `HEAD` et le reflog vivent dans la configuration locale, pas sur la machine. Envoyer un commit envoie le commit, pas le nom de la branche.
- Un commit ne peut pas être monté. Récupérez-le pour l'exécuter ou le modifier.
- L'historique est une chaîne de parents unique. `log` s'arrête à un commit dont les métadonnées manquent sur la machine interrogée.

## Voir aussi

- [Fusionner et nettoyer](/fr/docs/repo-branching-merge)
- [Push et pull en delta](/fr/docs/repo-branching-delta)
- [rdc repo diff](/fr/docs/repo-diff)
- [Dépôts](/fr/docs/repositories)
- [Tutoriel sur les branches](/fr/docs/tutorial-branching)
