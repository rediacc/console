---
title: "Réseau"
description: "Comment les services de dépôts isolés deviennent joignables : isolation réseau du noyau, proxy inverse, routes automatiques et un déploiement complet."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: fr
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Réseau

Chaque dépôt s'exécute dans son propre daemon Docker isolé, avec sa propre plage d'adresses privée. Un proxy inverse sur la machine découvre les conteneurs en marche à partir de leurs labels et leur achemine le trafic Internet, y compris TLS et la redirection TCP/UDP. Cette page couvre le modèle et un déploiement complet. Les détails se trouvent sur les pages filles.

Pour savoir comment les services obtiennent leurs adresses et pour le système d'emplacements `.rediacc.json`, voir [Services](/fr/docs/services-networking).

## Isolation réseau

L'isolation est automatique et exige un noyau Linux 6.1 ou plus récent.

- Les services se lient à `0.0.0.0` ou `127.0.0.1` comme d'habitude. Chacun se retrouve quand même sur l'adresse qui lui est attribuée.
- Un dépôt ne peut pas joindre les services d'un autre dépôt. Les forks sont traités de la même façon : une connexion qu'un fork établit vers les adresses de son parent atteint les services propres du fork, si bien qu'un fork ne touche jamais le parent (voir [Limites](/fr/docs/limits)).

## Comment fonctionne le routage

Un proxy inverse Traefik sur chaque machine détecte en quelques secondes les conteneurs en marche de tous les dépôts, lit leurs labels et applique le résultat : routage HTTP/HTTPS, terminaison TLS et redirection TCP/UDP.

Un conteneur portant le label `rediacc.service_port` et démarré avec `renet compose` devient routable sans configuration manuelle du proxy. La mise à jour de l'agent Rediacc sur une machine n'interrompt pas le trafic : le proxy continue de servir avec sa dernière configuration connue et les conteneurs applicatifs ne sont pas touchés.

Deux niveaux de labels contrôlent le routage :

- **Les labels `rediacc.*`** sont injectés automatiquement. Un service qui définit aussi `rediacc.service_port` obtient une route automatique, `{service}.{repo}.{machine}.{baseDomain}`. Un fork obtient `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Avec un token Cloudflare, il utilise le certificat générique du parent. Sans token, chaque adresse obtient [son propre certificat](/fr/docs/networking-tls).
- **Les labels `traefik.*`** sont écrits dans le fichier compose pour les domaines personnalisés, TLS et les points d'entrée.

Voir [Labels de routage](/fr/docs/networking-labels) pour les deux niveaux.

## Déployer une application web

Ceci déploie une application à `app.example.com` avec TLS. La base de données ne porte aucun label Traefik et reste interne.

1. Configurez la machine une seule fois ([Configuration d'une machine](/fr/docs/setup#infrastructure-configuration)) :

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Faites pointer un enregistrement A `app.example.com` vers l'IP publique de la machine ([DNS et ports](/fr/docs/networking-dns-ports)).
3. Ajoutez des labels au service dans `docker-compose.yml` :

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Démarrez le dépôt depuis un Rediaccfile dont `up()` exécute `renet compose -- up -d` :

   ```bash
   rdc repo up my-app
   ```

En quelques secondes, la route est découverte et un certificat est demandé, et `https://app.example.com` est en ligne.

## Dépannage

L'agent Rediacc sur la machine indique l'état du proxy, ses routes et leur santé. Depuis le poste de travail :

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problème | Cause | Solution |
|---|---|---|
| Service absent des routes | Conteneur arrêté ou labels manquants | Vérifiez le conteneur sur le daemon du dépôt et ses labels |
| Certificat non émis | Le DNS ne pointe pas vers la machine, ou le token Cloudflare est invalide | Vérifiez la résolution DNS et les permissions du token |
| 502 Bad Gateway | L'application n'écoute pas sur `loadbalancer.server.port` | Faites correspondre le port à l'application |
| Port TCP injoignable | Port non enregistré | Exécutez `rdc machine infra set <machine> --tcp-ports ...`, puis `rdc machine infra push` |
| Relais (STUN/TURN) injoignable | Adresses mises en cache au démarrage | Recréez le service après un changement de DNS ou d'IP |

## Voir aussi

- [Labels de routage](/fr/docs/networking-labels)
- [Certificats TLS](/fr/docs/networking-tls)
- [DNS et ports](/fr/docs/networking-dns-ports)
- [Services](/fr/docs/services)
- [Configuration d'une machine](/fr/docs/setup)
