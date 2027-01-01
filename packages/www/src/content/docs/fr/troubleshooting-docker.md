---
title: "Dépannage : Docker"
description: "Corrigez les conteneurs sur le mauvais daemon Docker, les conteneurs sans réseau et un daemon de dépôt qui échoue après une mise à niveau de l'agent Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: fr
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Dépannage : Docker

Chaque dépôt exécute son propre daemon Docker, isolé de l'hôte et des autres dépôts. La plupart des surprises avec Docker viennent du fait de parler au mauvais daemon ou de cette isolation.

## Les commandes Docker utilisent le mauvais daemon

Chaque dépôt a son propre daemon Docker. Lancez les commandes Docker par le shell du dépôt, qui sélectionne le bon daemon :

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Les conteneurs qui apparaissent sur le Docker propre de l'hôte viennent généralement de `sudo docker` dans un Rediaccfile. `sudo` supprime l'environnement qui sélectionne le daemon du dépôt, et Rediacc bloque l'appel. Supprimez `sudo` : les fonctions du Rediaccfile s'exécutent déjà avec les privilèges dont elles ont besoin.

## Pas de réseau dans `docker run`

Un conteneur démarré avec un simple `docker run` dans un shell de dépôt n'a aucun réseau routable : `apt update`, `pip install` et `curl` échouent donc sur le DNS. C'est voulu : les dépôts sont isolés les uns des autres, et les services démarrés avec `renet compose` reçoivent leurs propres adresses. Pour un conteneur ponctuel, ajoutez `--network host` :

```bash
docker run --rm --network host -it ubuntu bash
```

Pour les services de production, utilisez un Rediaccfile ([Services](/fr/docs/services)).

## Le daemon échoue après une mise à niveau de l'agent Rediacc

La configuration Docker du dépôt est reconstruite à chaque démarrage : aucune migration n'est donc nécessaire. Redémarrez les daemons des dépôts sur la version installée, un dépôt à la fois. Cela redémarre les conteneurs de chaque dépôt :

```bash
rdc machine restart-services server-1 --include-docker
```

Si un dépôt échoue encore, arrêtez-le puis redémarrez-le, et lisez ensuite les constats de la machine :

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Voir aussi

- [Dépannage](/fr/docs/troubleshooting)
- [Services](/fr/docs/services)
