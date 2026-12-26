---
title: "GPU"
description: "Donnez à un dépôt l'accès à un GPU grâce à une autorisation de périphérique CDI : listez les GPU de la machine, accordez et retirez des périphériques, réservez une carte en exclusivité et travaillez sous WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: fr
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU

Un dépôt n'atteint un GPU qu'au moyen d'une **autorisation de périphérique**. La machine publie ses GPU sous forme de périphériques nommés, et un opérateur accorde à un dépôt les noms qu'il peut utiliser. Un dépôt sans autorisation n'a aucun GPU, et un [fork](/fr/docs/repositories) démarre sans autorisation même lorsque son parent en a une.

Les noms de périphériques suivent la Container Device Interface (CDI) utilisée par Docker 25 et suivants, sous la forme `<vendor>/<class>=<device>`, par exemple `nvidia.com/gpu=all`.

## Comment fonctionne une autorisation

Chaque dépôt exécute son propre daemon Docker, qui refuse toute manière d'attacher du matériel à un conteneur : les options de `docker run` ne peuvent donc pas atteindre un GPU. Une autorisation est la seule porte.

- Une autorisation nomme exactement un périphérique : `nvidia.com/gpu=all` admet ce nom et pas `nvidia.com/gpu=0`.
- Elle prend effet à la requête Docker suivante, sans redémarrage du daemon.
- Un nom mal orthographié est refusé à l'écriture de l'autorisation.
- Les forks et les copies ont besoin de leur propre autorisation.

## Préparer la machine

`rdc machine setup <machine>` détecte les GPU de la machine. Lorsqu'un GPU NVIDIA est présent, la configuration installe aussi le NVIDIA Container Toolkit et publie ses périphériques, et elle les actualise à chaque exécution pour suivre les changements de pilote.

Noms de périphériques :

- NVIDIA : `nvidia.com/gpu=all` et un nom par carte.
- N'importe quel nœud de rendu, sans logiciel de fournisseur sur l'hôte : `rediacc.io/dri=renderD128`.
- AMD : `rediacc.io/amd=gpu0` par carte, ou `all`. Le calcul AMD exige les bibliothèques ROCm dans l'image du conteneur.

## Lister, accorder et retirer

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` affiche chaque GPU avec son nom, la version du pilote, la mémoire et la plateforme (native ou WSL), chaque nom de périphérique qui peut être accordé et les dépôts qui détiennent chacun. Ajoutez `-o json` pour l'inventaire complet. `grant` et `revoke` peuvent être répétés avec différentes valeurs de `--device`.

Après une autorisation, `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` fonctionne dans ce dépôt. Sans l'autorisation, il est refusé et le message nomme l'autorisation manquante. Un périphérique retiré reste attaché aux conteneurs qui le détiennent déjà jusqu'à leur redémarrage.

## Autorisations exclusives

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Une autorisation exclusive réserve un périphérique à un seul dépôt : elle est refusée lorsqu'un autre dépôt détient le nom, et les autorisations ultérieures de ce nom sont refusées tant qu'elle existe. C'est une réservation, pas un ordonnanceur : les conteneurs du dépôt autorisé se partagent donc quand même la carte.

## Outils de l'hôte dans un Rediaccfile

Un outil de l'hôte comme `nvidia-smi` appelé depuis `up()` ou `down()` utilise la même autorisation. Sans elle, l'outil échoue avec le périphérique manquant et le journal nomme la commande d'autorisation. Un outil qui a besoin de plus que le périphérique exige une autorisation de chemin, voir [Privilèges](/fr/docs/services-privileges).

## Écritures toujours refusées

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, les périphériques bruts `/dev/dri` ou `/dev/kfd`, les montages sous `/dev` et les règles de cgroup de périphériques sont tous refusés, autorisés ou non. Utilisez à la place le nom CDI (`--device nvidia.com/gpu=all`, ou `devices:` dans compose, ou `rediacc.io/dri=renderD128`). `group_add` avec `video` ou `render` est accepté mais n'accorde rien.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Sous WSL2, le pilote Windows fournit le GPU. La machine déclare sa plateforme comme `wsl`, et la configuration publie les périphériques NVIDIA sous leur forme WSL. Une mise à jour du pilote sous Windows est prise en compte à la prochaine exécution de `rdc machine setup`. Accorder, lister et retirer fonctionnent comme sur une machine native.

## Voir aussi

- [Privilèges et capacités](/fr/docs/services-privileges)
- [Services](/fr/docs/services)
- [Dépôts](/fr/docs/repositories)
