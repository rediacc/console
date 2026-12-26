---
title: "Vérifier et réparer les sauvegardes"
description: "Vérifiez que les instantanés se restaurent, prouvez que la clé de disque fonctionne, réparez les chunks endommagés, récupérez ce qui reste et lisez les alertes d'échec."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: fr
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Vérifier et réparer les sauvegardes

Un instantané envoyé n'est pas encore un instantané qui se restaure. Chaque instantané porte un état de vérification, et les contrôles ci-dessous le font évoluer.

| État | Défini par | Prouve |
|-------|--------|--------|
| `unverified` | Chaque nouvel instantané | Rien pour l'instant |
| `verified` | Le contrôle ponctuel après une exécution, `--deep`, ou un passage `--store` sans erreur | L'ancre ou les chunks stockés correspondent à leurs hachages |
| `proven` | `rdc backup check` ou `--restore-test` | La clé de disque ouvre un contenu réel |
| `failed` | Tout contrôle qui a trouvé un problème | À ne pas utiliser |

Un instantané `failed` le reste jusqu'à ce qu'un contrôle qui a lu les mêmes données réussisse. La rétention conserve aussi l'instantané `verified` le plus récent et l'instantané `proven` le plus récent de chaque flux, et supprimer l'un ou l'autre est refusé.

## Lancer un contrôle

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` recalcule le hachage de chaque cellule sur la machine.
- `--store` demande au serveur de recalculer le hachage de chaque chunk stocké et de nommer ceux qui manquent ou sont corrompus. La vérification couvre le dépôt avec ses forks et ses copies sur d'autres machines, car ils partagent des chunks.
- `--restore-test` restaure l'instantané de l'ancre sous un nom jetable depuis le magasin, le compare puis supprime la copie. `--restore-to <machine>` l'exécute ailleurs lorsque la source manque d'espace libre.
- `rdc backup check` prend l'instantané le plus récent de ce dépôt provenant de sa machine, ouvre son listage avec la clé de disque et restaure un fichier dans un répertoire temporaire. Vérifiez un fork sous la forme `name:tag`. `--path <file>` choisit le fichier. Un instantané sans listage stocké n'est pas `proven`.

Les trois premiers ne peuvent pas être combinés. Les unités planifiées ne détiennent aucune clé de disque : `check` et `--restore-test` s'exécutent donc depuis la CLI. Un `check` chaque mois et un `--restore-test` chaque trimestre constituent une cadence raisonnable.

## Vérification planifiée

`rdc backup schedule` ajoute un contrôle ponctuel de cellules aléatoires après chaque exécution et un minuteur quotidien qui vérifie entièrement un dépôt par exécution, en les parcourant tous à tour de rôle. Le bloc `verify` d'une stratégie règle cela.

## Prouver la restauration sur chaque machine

Une machine qui n'a jamais fait l'aller-retour n'est pas sauvegardée.

1. Exécutez `rdc backup snapshot my-app`.
2. Confirmez-le avec `rdc backup manifests my-app -o json`.
3. Exécutez `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Comparez la copie, puis exécutez `rdc repo delete my-app-drill --yes`.

Le dépôt actif n'est pas touché. Laissez tourner tout ancien dispositif de sauvegarde jusqu'à ce que ce test ait réussi.

## Réparer et récupérer

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` demande au serveur de relire chaque objet endommagé, de ne le supprimer que s'il est toujours incorrect, et de renvoyer la cellule depuis l'ancre de la machine. Elle refuse tant qu'une sauvegarde détient la lignée, marque les instantanés concernés comme `failed` et se termine avec un code non nul lorsque l'ancre manque d'un chunk. `--dry-run` ne change rien.

`--salvage` s'adresse aux instantanés qui ne peuvent pas être réparés. Il ne restaure que sous un nouveau nom, écrit les cellules défectueuses comme des trous, les liste par plage d'octets et se termine avec un code non nul accompagné de `restored-damaged`. Un trou dans l'en-tête de chiffrement du dépôt rend l'image impossible à ouvrir, mais un fichier unique éloigné d'une cellule défectueuse se restaure tout de même avec `--path`.

## Clés de listage

Les listages d'instantanés sont scellés avec une clé publique que la CLI installe au déploiement de la planification. `rdc backup toc-key sync my-app --dry-run` la vérifie, et `--replace` en remplace une différente. Un instantané sans listage se restaure tout de même en entier.

## Alertes d'échec

Un instantané ou une vérification en échec, ou un flux qui cesse de rapporter, parvient au compte sous forme d'un e-mail récapitulatif quotidien par abonnement, contrôlé par la préférence de santé des sauvegardes sur la page Notifications du portail. `rdc machine health` affiche une vérification en échec et se termine avec un code non nul. Les objectifs ajoutent leurs propres alertes, voir [Sauvegardes de niveau critique](/fr/docs/backup-restore-critical).

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Instantanés de sauvegarde](/fr/docs/backup-restore-snapshots)
