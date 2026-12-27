---
title: "Migrer des fichiers Compose"
description: "Adaptez un docker-compose.yml pour un dépôt Rediacc : réseau de l'hôte, noms de services et liaison automatique."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: fr
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Migrer des fichiers Compose

Chaque dépôt exécute son propre daemon Docker, et chacun de ses services reçoit sa propre adresse. Un fichier compose écrit pour Docker ordinaire demande quelques suppressions avant de s'exécuter sous `renet compose`, la commande de l'agent Rediacc qui démarre les services. Rien n'est à ajouter.
`rdc repo import-check` liste les changements dont un fichier compose a besoin, vérifiés d'après les règles qu'un dépôt applique. Voir [Vérifier d'abord l'application](/fr/docs/migration#check-the-app-first).

## Avant et après

Fichier traditionnel :

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Fichier du dépôt :

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Ce qui change

1. **Supprimez les correspondances `ports:`.** Le réseau de l'hôte les ignore. Pour exposer un service en HTTP, ajoutez le label `rediacc.service_port`. La redirection TCP et UDP utilise `rediacc.tcp_ports` et `rediacc.udp_ports`.
2. **Supprimez `network_mode`.** `renet compose` définit le réseau de l'hôte sur chaque service.
3. **Gardez les politiques de redémarrage.** Elles sont gérées automatiquement, et les conteneurs arrêtés sont relevés par un chien de garde.
4. **Connectez-vous par nom de service.** Chaque nom de service se résout vers la bonne adresse à l'intérieur du dépôt, par exemple `postgres` ou `redis`. Les IP brutes dans les chaînes de connexion, surtout celles stockées dans des bases de données ou des fichiers de configuration, cassent l'isolation des forks. Les noms se résolvent correctement dans chaque fork.
5. **Laissez la liaison tranquille.** Un service peut écouter sur `0.0.0.0` ou `localhost` et se retrouve quand même sur sa propre adresse. Les conflits de ports entre dépôts ne peuvent pas se produire.

L'adresse d'un service est aussi disponible sous `{SERVICE}_IP` : le nom du service en majuscules, avec les tirets remplacés par des traits de soulignement. Le service `listmonk-app` devient `LISTMONK_APP_IP`. La liaison explicite à cette adresse est facultative.

## Paramètres bloqués

`privileged: true`, `pid: host`, `ipc: host` et les montages de l'hôte vers des chemins système sont rejetés. Ne définissez pas les labels que `renet compose` injecte, comme `rediacc.service_ip`. Les labels à définir à la main sont listés dans [Labels de routage](/fr/docs/networking-labels).

## Vérifier le résultat

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Si un service se comporte mal, confirmez qu'il a démarré par `renet compose` et non par `docker compose`.

## Voir aussi

- [Guide de migration](/fr/docs/migration)
- [Services](/fr/docs/services-networking) pour l'attribution des adresses
- [Réseau](/fr/docs/networking) pour les routes et les domaines
- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
