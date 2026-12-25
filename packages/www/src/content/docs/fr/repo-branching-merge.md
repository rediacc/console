---
title: "Fusionner et nettoyer les commits"
description: "Fusionnez un fork ou un commit dans un autre sans modifier un dépôt actif, puis collectez les commits inaccessibles et vérifiez les références."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: fr
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Fusionner et nettoyer les commits

`rdc repo merge` apporte un commit ou un fork source dans un fork de travail cible. Le résultat est construit dans une copie puis échangé : une fusion interrompue laisse donc la cible d'origine intacte. `rdc repo gc` et `rdc repo admin fsck` gardent le magasin de commits en ordre. Pour le modèle des commits et des branches, voir [Branches à la manière de Git](/fr/docs/repo-branching).

## Fusionner

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Option | Description |
|---|---|
| `--from <source>` | Commit ou fork source. Obligatoire |
| `--force` | Arrêter d'abord une cible montée ou en marche, puis fusionner. Sans elle, une telle cible est refusée |
| `--resolve <ours\|theirs>` | Fusion à trois voies par fichier. Les fichiers modifiés des deux côtés gardent la version de la cible (`ours`) ou prennent celle de la source (`theirs`) |
| `--base <guid>` | Ancêtre commun pour la fusion à trois voies. Par défaut le parent du commit source, ou le commit actuel de la cible |

Sans `--resolve`, la fusion prend l'image source entière : la cible devient donc la source. Avec `--resolve`, les fichiers modifiés d'un seul côté sont pris de ce côté, et les fichiers modifiés des deux côtés suivent l'option. Les chemins en conflit sont signalés :

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

La résolution travaille sur des fichiers entiers. Elle ne produit ni blocs au niveau de la ligne ni marqueurs de conflit.

## Collecter les commits inaccessibles

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Un commit est accessible lorsqu'une pointe de branche ou `HEAD` y mène par la chaîne des parents. `gc` liste les commits de la machine qu'aucune référence n'atteint et ne les supprime qu'avec `--apply`. Un commit monté ou un fork de travail n'est jamais collecté. Les données qu'une promotion a remplacées ne le sont pas non plus : `gc` affiche ces entrées `pre-promote-` dans une liste à part, et `rdc repo delete <name>:pre-promote-<date>` en supprime une qui n'est plus nécessaire. Écrivez toujours la partie après les deux-points : sans elle, le nom désigne l'application elle-même. La commande est alors refusée tant que la configuration contient un fork de l'application, et sinon elle supprime l'application.

## Vérifier les références

```bash
rdc repo admin fsck -m server-1
```

`fsck` est en lecture seule. Il signale les références pendantes (une branche ou `HEAD` qui pointe vers un commit absent de la machine) et les commits orphelins (des commits qu'aucune référence n'atteint). Pour supprimer les commits orphelins, consultez d'abord l'aperçu de `rdc repo gc -m server-1`, puis ajoutez `--apply`.

## Voir aussi

- [Branches à la manière de Git](/fr/docs/repo-branching)
- [rdc repo diff](/fr/docs/repo-diff)
