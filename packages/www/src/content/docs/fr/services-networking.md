---
title: "Réseau des services"
description: "Comment les services obtiennent des IP de loopback, comment les conteneurs se joignent par nom, et comment se comportent les politiques de redémarrage."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: fr
sourceHash: "3e717c7f0501abc7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Réseau des services

Chaque dépôt obtient son propre sous-réseau de 64 adresses de loopback dans la plage `127.x.x.x`, et chaque service se lie à une adresse unique à l'intérieur. Les services de dépôts différents peuvent utiliser les mêmes ports sans conflit. Pour savoir comment les services sont exposés par le proxy inverse, voir [Réseau](/fr/docs/networking).

## La carte des services

`.rediacc.json` à la racine du dépôt associe chaque nom de service à un **emplacement**, et chaque emplacement est une adresse du sous-réseau :

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Le fichier n'a pas besoin d'être écrit à la main. `rdc repo up` analyse chaque répertoire qui a un Rediaccfile à la recherche d'un fichier compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` ou `compose.yaml`), ajoute les nouveaux services au prochain emplacement libre et enregistre le résultat.

L'adresse d'un service est `slot + 2` dans le sous-réseau du dépôt. Les deux premières adresses et la dernière sont réservées : un dépôt contient donc jusqu'à 61 services (emplacements 0 à 60). Pour l'ID réseau `2816`, la base est `127.0.11.0` :

| Service | Emplacement | Adresse |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

Chaque adresse est exportée vers le Rediaccfile sous `{SERVICE}_IP`, avec le nom en majuscules et les tirets changés en traits de soulignement : `listmonk-app` devient `LISTMONK_APP_IP`.

## Utiliser les services dans compose

`renet compose` définit le réseau de l'hôte sur chaque service. N'ajoutez pas `network_mode: host` à la main. Un service peut se lier à `0.0.0.0` ou `localhost` et se retrouve tout de même sur sa propre adresse. Pour se connecter à un autre service, utilisez son **nom de service**, qui se résout vers la bonne adresse, forks compris.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Ne mettez pas `${POSTGRES_IP}` dans des chaînes de connexion stockées dans des bases de données ou des fichiers de configuration. Cela fige une IP brute, casse l'isolation des forks et échoue à la validation.

Les forks obtiennent des routes sous le sous-domaine du parent, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Les domaines personnalisés sont ignorés pour les forks.

## Politiques de redémarrage

`restart: always`, `unless-stopped` et `on-failure` peuvent être gardés sans risque dans compose. Rediacc les remplace par `restart: no` sur les conteneurs en marche : le redémarrage propre de Docker ne peut donc pas relancer un conteneur depuis un état périmé pendant le point de contrôle et la restauration. La valeur d'origine est stockée dans `.rediacc.json` sous `services.<name>.restart_policy`, et un chien de garde au niveau de la machine redémarre les conteneurs arrêtés en conséquence.

- Le chien de garde attend 30 secondes après un arrêt pour ne pas se battre avec un opérateur qui vient d'exécuter `docker stop`.
- `on-failure` ne redémarre qu'après une sortie non nulle. Un arrêt propre (sortie 0) n'est pas un échec et reste arrêté.
- Les conteneurs arrêtés volontairement pour une sauvegarde à froid sont redémarrés ensuite quelle que soit leur politique.
- `docker inspect` affiche toujours `no`. La politique enregistrée dans `.rediacc.json` est l'intention réelle.
- Une politique enregistrée périmée est corrigée en relançant `rdc repo up`, qui recrée le conteneur.

## Le réseau en pont est désactivé

Le daemon Docker d'un dépôt n'a pas de réseau en pont. Un simple `docker run <image>` dans un shell de dépôt démarre, mais le conteneur n'a qu'une interface de loopback, ni DNS ni accès sortant, car l'isolation de loopback entre dépôts serait sinon contournée. Utilisez `renet compose` pour les services. Pour un débogage ponctuel, passez `--network host` :

```bash
docker run --rm --network host -it ubuntu bash
```

## Voir aussi

- [Services](/fr/docs/services)
- [Réseau](/fr/docs/networking)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
