---
title: "Règles de réseau"
description: "Adresses de loopback, noms de services, routes, redirection de ports et stockage dans un dépôt Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: fr
sourceHash: "a5bf5037c6c87a83"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Règles de réseau

Chaque dépôt a son propre daemon Docker et son propre bloc d'adresses de loopback, et chaque service en obtient une. Ces règles décrivent comment les services se trouvent entre eux, comment le trafic les atteint de l'extérieur, et où vivent leurs données.

## Adresses et isolation

- **Une adresse par service.** Les services se lient à `0.0.0.0` ou `localhost`, et le noyau redirige la liaison vers l'adresse propre du service. Se lier à `${SERVICE_IP}` fonctionne toujours mais n'est pas obligatoire.
- **Les contrôles de santé** peuvent utiliser `localhost` ou `${SERVICE_IP}`.
- **Les conflits de ports entre dépôts ne peuvent pas se produire.**
- **Les dépôts ne peuvent pas se joindre.** Le noyau bloque les connexions vers des adresses hors de la plage propre au dépôt. La seule exception est un fork, dont les connexions vers la plage de son parent sont redirigées vers les services propres du fork : il lit donc sa propre copie des données et jamais celle du parent.
- **Un simple `docker run` n'a aucun réseau.** Le daemon du dépôt désactive le réseau en pont : un conteneur démarré à la main n'a donc que le loopback. Utilisez `renet compose`, ou passez `--network host` à un conteneur ponctuel.

## Noms de services

Les services se connectent entre eux par leur nom de service compose, comme `db` ou `redis`. Chaque nom se résout vers la bonne adresse à l'intérieur du dépôt. Les noms DNS propres à Docker ne fonctionnent pas avec le réseau de l'hôte.

Ne stockez pas `${DB_IP}` ni d'adresses brutes dans des fichiers ou des bases de données. Un fork redirige les adresses de son parent, mais sur une seule génération : un fork d'un fork contient encore des adresses qui ne mènent nulle part. Les noms se résolvent toujours correctement.

## Routes

Le nom du service compose est la première partie de l'URL de la route.

| Dépôt | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Les forks réutilisent le certificat générique du parent : ils n'ont donc besoin d'aucun nouveau certificat. Les domaines personnalisés utilisent des labels Traefik et appartiennent au dépôt d'origine : ils ne conviennent donc pas aux forks. La configuration du domaine et de TLS figure dans [Configuration du trafic public](/fr/docs/setup-infrastructure).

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
- Le datastore est un pool de taille fixe. `rdc machine status <machine> --system` affiche l'espace libre, et `rdc datastore resize` l'agrandit. Voir [Datastores](/fr/docs/setup-datastore).

## Voir aussi

- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
- [Réseau](/fr/docs/networking)
- [Services](/fr/docs/services)
