---
title: "Démarrage automatique au boot"
description: "Montez les dépôts et démarrez leurs services automatiquement au démarrage d'une machine."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: fr
sourceHash: "9bc1fad33a3b86cb"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Démarrage automatique au boot

Sans démarrage automatique, les dépôts doivent être montés et démarrés à la main après un redémarrage de la machine. Avec le démarrage automatique activé, la machine monte le dépôt, démarre son daemon Docker et exécute `up()` au démarrage. À l'arrêt, elle exécute `down()`, arrête les daemons et ferme les volumes chiffrés.

Activer le démarrage automatique stocke un fichier de clé du dépôt sur le disque de la machine. Toute personne disposant d'un accès root à la machine peut alors monter le dépôt sans la clé de disque. Pesez cela par rapport au modèle de menace avant.

## Activer et désactiver

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

La clé de disque continue de fonctionner tant que le démarrage automatique est activé. La désactivation supprime la clé stockée.

## Après un transfert entre machines

Après `repo push`, `repo pull` ou une migration, le fichier de clé sur la nouvelle machine ne correspond plus. Lorsque le démarrage automatique est activé, `rdc repo up` le détecte et régénère le fichier de clé, en affichant `Refreshing keyfile credential for <guid>`. La clé de disque n'est jamais modifiée. Lorsque le démarrage automatique est désactivé, la vérification est sautée, et un échec ne bloque pas le déploiement.

## Reprise après le démarrage

Un réconciliateur périodique relève les dépôts qui tombent après le démarrage. Voir [Démarrage automatique et reprise](/fr/docs/autostart-recovery).

## Voir aussi

- [Services](/fr/docs/services)
- [Démarrage automatique et reprise](/fr/docs/autostart-recovery)
- [Dépôts](/fr/docs/repositories)
