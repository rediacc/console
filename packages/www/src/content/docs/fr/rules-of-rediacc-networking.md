---
title: "Règles de réseau"
description: "Adresses des services, noms de services, routes, redirection de ports et stockage dans un dépôt Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: fr
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Règles de réseau

Chaque dépôt a son propre daemon Docker et sa propre plage d'adresses privée, et chaque service en obtient une. Ces règles décrivent comment les services se trouvent entre eux, comment le trafic les atteint de l'extérieur, et où vivent leurs données.

## Adresses et isolation

- **Une adresse par service.** Les services se lient à `0.0.0.0` ou `localhost`, et chacun se retrouve quand même sur sa propre adresse. Se lier à `${SERVICE_IP}` fonctionne toujours mais n'est pas obligatoire.
- **Les contrôles de santé** peuvent utiliser `localhost` ou `${SERVICE_IP}`.
- **Les conflits de ports entre dépôts ne peuvent pas se produire.**
- **Les dépôts ne peuvent pas se joindre.** Les connexions vers des adresses hors de la plage propre au dépôt sont bloquées. Un fork est aussi pris en charge : ses connexions vers les adresses de son parent atteignent les services propres du fork, il lit donc sa propre copie des données et jamais celle du parent.
- **Un simple `docker run` n'a aucun réseau.** Le daemon du dépôt désactive le réseau en pont : un conteneur démarré à la main n'a donc aucun accès réseau. Utilisez `renet compose`, ou passez `--network host` à un conteneur ponctuel.

## Noms de services

Les services se connectent entre eux par leur nom de service compose, comme `db` ou `redis`. Chaque nom se résout vers la bonne adresse à l'intérieur du dépôt. Les noms DNS propres à Docker ne fonctionnent pas avec le réseau de l'hôte.

Ne stockez pas `${DB_IP}` ni d'adresses brutes dans des fichiers ou des bases de données. Un fork redirige les adresses de son parent, mais sur une seule génération : un fork d'un fork contient encore des adresses qui ne mènent nulle part. Les noms se résolvent toujours correctement.

## Routes

Le nom du service compose est la première partie de l'URL de la route.

| Dépôt | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Avec un token Cloudflare, les forks utilisent le certificat générique du parent et n'ont besoin d'aucun nouveau certificat. Sans token, chaque adresse d'un fork obtient [son propre certificat](/fr/docs/networking-tls). Les domaines personnalisés utilisent des labels Traefik et appartiennent au dépôt d'origine : ils ne conviennent donc pas aux forks. La configuration du domaine et de TLS figure dans [Configuration du trafic public](/fr/docs/setup-infrastructure).

Redirigez les ports non HTTP avec des labels :

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Stockage

- Tout ce que Docker stocke, y compris les images, les volumes nommés et les couches de conteneurs, se trouve à l'intérieur du dépôt chiffré. Il est sauvegardé et forké avec le dépôt.
- Les montages liés sous `${REDIACC_WORKING_DIR}` sont recommandés pour la clarté. Les volumes nommés sont aussi sûrs.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Les instantanés capturent tout le dépôt, données montées par liaison comprises.
- Le datastore est un pool de taille fixe. `rdc machine status <machine> --system` affiche l'espace libre. Pour l'agrandir, voir [Agrandir un datastore](/fr/docs/setup-datastore#grow-a-datastore).

## Voir aussi

- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
- [Réseau](/fr/docs/networking)
- [Services](/fr/docs/services)
