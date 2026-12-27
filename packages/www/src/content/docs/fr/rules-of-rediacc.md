---
title: "Règles de Rediacc"
description: "Les conventions qu'une application doit suivre pour s'exécuter dans un dépôt Rediacc : Rediaccfile, compose, déploiement et erreurs courantes."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: fr
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Règles de Rediacc

Chaque dépôt s'exécute dans un environnement isolé avec son propre daemon Docker, un volume chiffré et une plage d'adresses dédiée. Une application qui suit les règles de cette page y fonctionne sans modification. Le réseau, le stockage, la migration à chaud et la sécurité ont leurs propres pages.

## Rediaccfile

- Chaque dépôt a besoin d'un `Rediaccfile`, un script bash avec des fonctions de cycle de vie.
- `up()` démarre les services et `down()` les arrête. `info()` est facultatif et rapporte l'état.
- Le fichier est chargé avec `source` : il peut donc utiliser des variables du shell comme des variables d'environnement.

| Variable | Description |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Racine du dépôt monté |
| `REDIACC_NETWORK_ID` | Identifiant de l'environnement isolé du dépôt |
| `REDIACC_REPOSITORY` | GUID du dépôt |
| `{SVCNAME}_IP` | Adresse d'un service, avec le nom du service en majuscules |

Exemple minimal :

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Utilisez `renet compose`, jamais `docker compose`.** C'est la commande de l'agent Rediacc sur la machine ; elle applique l'isolation réseau, le réseau de l'hôte, les adresses par service et les labels de service.
- **Ne définissez pas `network_mode`.** Le réseau de l'hôte est imposé à chaque service.
- **Ne définissez pas les labels que `renet compose` injecte**, comme `rediacc.service_ip`. Les labels à définir à la main sont listés dans [Labels de routage](/fr/docs/networking-labels).
- **Les correspondances `ports:` sont ignorées.** Ajoutez `rediacc.service_port` pour une route HTTP (un service sans lui n'en obtient aucune), et `rediacc.tcp_ports` ou `rediacc.udp_ports` pour rediriger d'autres ports.
- **Ne démarrez pas de services avec un simple `docker run`.** Un tel conteneur est supprimé au redémarrage de la machine ou à l'arrêt du dépôt, avec tout ce qu'il a écrit en dehors d'un volume. Les services Compose démarrés par `up()` sont recréés au démarrage suivant.
- **Les politiques de redémarrage sont sûres.** Elles sont gérées automatiquement, et les conteneurs arrêtés sont relevés.
- **Les paramètres dangereux sont rejetés.** `privileged: true`, `pid: host`, `ipc: host` et les montages de l'hôte vers des chemins système échouent, dans compose comme sur l'API Docker.

Dans chaque conteneur, `SERVICE_IP` contient sa propre adresse et `REDIACC_NETWORK_ID` l'identifiant de l'environnement du dépôt.

## Déploiement

| Commande | Effet |
|---------|--------|
| `rdc repo up` | Monte le volume si nécessaire, puis exécute `up()` |
| `rdc repo down` | Exécute `down()` ; `--unmount` arrête aussi le Docker de l'application et verrouille le volume |
| `rdc repo fork` | Crée une copie isolée avec son propre GUID et son propre environnement, prête en quelques secondes quelle que soit la taille, car elle partage les données inchangées avec l'original |
| `rdc repo promote <fork>` | Remplace les données de l'original par celles du fork, en conservant son identité ; les anciennes données restent comme fork de sauvegarde, et `promote` sur celui-ci les rétablit |

Après un déploiement, `repo up` et `repo fork --up` affichent le modèle d'URL de chaque service étiqueté avec `rediacc.service_port`. Les routes deviennent actives quelques secondes plus tard. Un avertissement « Proxy is not running » dans les environnements de développement est informatif.

Promouvoir un fork testé est le chemin de mise à niveau sûr : forkez, mettez à niveau le fork, vérifiez, puis promouvez.

## Erreurs courantes

| Erreur | À la place |
|---------|---------|
| `docker compose` dans le Rediaccfile | `renet compose` |
| `privileged: true` | Inutile. Un service demande des capacités une par une avec un [label ou `cap_add`](/fr/docs/services-privileges#capability-labels) |
| IP brutes dans la configuration stockée | Des noms de services, qui se résolvent correctement dans chaque fork |
| `rdc term connect -c` pour contourner une commande en échec | Signalez l'échec avec `rdc feedback report` |
| Restes après une suppression héritée | `rdc machine prune <machine>` |

## Voir aussi

- [Règles de réseau](/fr/docs/rules-of-rediacc-networking) pour les adresses, les routes et le stockage
- [Règles de la migration à chaud](/fr/docs/rules-of-rediacc-criu) pour le point de contrôle et la restauration
- [Règles de sécurité](/fr/docs/rules-of-rediacc-security) pour le chiffrement, le bac à sable et les politiques de l'hôte
- [Services](/fr/docs/services)
- [Guide de migration](/fr/docs/migration)
