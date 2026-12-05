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
sourceHash: "c025d06c5e0f700a"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Réseau

Chaque dépôt s'exécute dans son propre daemon Docker isolé, avec sa propre plage d'IP de loopback. Un proxy inverse sur la machine découvre les conteneurs en marche à partir de leurs labels et leur achemine le trafic Internet, y compris TLS et la redirection TCP/UDP. Cette page couvre le modèle et un déploiement complet. Les détails se trouvent sur les pages filles.

Pour savoir comment les services obtiennent leurs IP de loopback et pour le système d'emplacements `.rediacc.json`, voir [Services](/fr/docs/services-networking).

## Isolation réseau

L'isolation est automatique et exige un noyau Linux 6.1 ou plus récent.

- Les services se lient à `0.0.0.0` ou `127.0.0.1` comme d'habitude. Le noyau réécrit l'adresse vers l'IP de loopback attribuée au service.
- Une connexion vers une IP de loopback hors de la plage `/26` propre au dépôt est bloquée : un dépôt ne peut donc pas en joindre un autre. Les forks sont la seule exception : leurs connexions vers la plage du parent sont redirigées vers les services propres du fork (voir [Limites](/fr/docs/limits)).

## Comment fonctionne le routage

Deux composants s'exécutent sur chaque machine. Le serveur de routes découvre les conteneurs sur tous les daemons de dépôts et lit leurs labels. Traefik interroge le serveur de routes toutes les quelques secondes et applique le résultat : routage HTTP/HTTPS, terminaison TLS et redirection TCP/UDP.

Un conteneur démarré avec `renet compose` devient routable sans configuration manuelle du proxy. La mise à jour de renet sur une machine redémarre brièvement le serveur de routes. Traefik continue de servir avec sa dernière configuration connue pendant ce temps : le trafic n'est donc pas interrompu et les conteneurs applicatifs ne sont pas touchés.

Deux niveaux de labels contrôlent le routage :

- **Les labels `rediacc.*`** sont injectés automatiquement. Un conteneur qui n'a que ceux-là obtient une route automatique, `{service}.{repo}.{machine}.{baseDomain}`. Un fork obtient `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` sous le certificat générique du parent : un fork n'a donc besoin d'aucun nouveau certificat.
- **Les labels `traefik.*`** sont écrits dans le fichier compose pour les domaines personnalisés, TLS et les points d'entrée.

Voir [Labels de routage](/fr/docs/networking-labels) pour les deux niveaux.

## Déployer une application web

Ceci déploie une application à `app.example.com` avec TLS. La base de données ne porte aucun label Traefik et reste interne.

1. Configurez la machine une seule fois ([Configuration d'une machine](/fr/docs/setup#infrastructure-configuration)) :

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token -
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

Lancez les contrôles sur la machine avec `renet proxy status`, `renet proxy routes` et `renet proxy health`.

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
