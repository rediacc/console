---
title: "Certificats TLS"
description: "Certificats Let's Encrypt automatiques, couverture générique, export des certificats dans un dépôt et synchronisation du cache côté client."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: fr
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Certificats TLS

Les certificats sont émis automatiquement par Let's Encrypt. Avec un token Cloudflare, ce sont des certificats génériques, émis avec le défi DNS-01. Sans token, chaque adresse obtient son propre certificat. Les identifiants se définissent une fois par configuration et sont partagés par toutes les machines. Le renouvellement a lieu sur la machine environ 30 jours avant l'expiration, sans aucune action nécessaire.

## Configurer l'émission

1. Créez un token d'API Cloudflare avec `Zone:Zone:Read` et `Zone:DNS:Edit` sur les domaines à sécuriser.
2. Enregistrez-le et poussez la configuration :

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Sans le token, HTTPS fonctionne pour chaque adresse qui pointe vers la machine, tant que Let's Encrypt peut y joindre le port 443. Les certificats génériques ne peuvent pas être émis : chaque nouvelle adresse demande donc son propre certificat, et un fork en demande un par service web. Let's Encrypt en autorise [50 par domaine et par semaine](/fr/docs/limits-networking#https-routes-and-certificates).

## Ce que reçoit chaque route

Avec le token :

- **Les routes automatiques** utilisent un générique par dépôt, `*.marketing.server-1.example.com`, demandé au premier `rdc repo up`.
- **Les forks** réutilisent le générique du parent et ne déclenchent jamais de nouvelle demande.
- **Les routes de domaine personnalisé** (`rediacc.domain`) utilisent le générique du domaine de base, `*.example.com`. Leur seconde adresse, sous la machine, utilise `*.server-1.example.com`.
- **Les routes avec `tls.certresolver=letsencrypt`** obtiennent des noms génériques ajoutés à partir du nom d'hôte de la route. Un nom d'hôte hors du domaine de base obtient un certificat pour ce seul nom.

## Utiliser un certificat dans un conteneur

Un service qui lit lui-même les fichiers de certificat, comme un serveur de messagerie, y adhère avec le label `rediacc.cert_export=true` sur son conteneur routé. La machine écrit alors les certificats des hôtes nommés dans les règles Traefik de ce dépôt dans le montage du dépôt :

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Seuls les propres hôtes d'un dépôt sont exportés : aucun dépôt ne peut donc recevoir le certificat d'un autre. Les fichiers sont actualisés toutes les quelques minutes et à chaque changement de routes. Montez le répertoire en lecture seule depuis le fichier compose. Un fichier compose dans un sous-répertoire comme `mail/` l'atteint par le parent :

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Si `data/tls/<domain>/` reste vide, vérifiez trois choses :

1. Le conteneur routé porte `rediacc.cert_export=true`.
2. Le domaine apparaît dans l'une de ses règles Traefik `Host` ou `HostSNI` et a un certificat émis.
3. L'export est installé. `rdc machine infra push <machine>` l'installe avec le proxy ; relancez la commande en cas de doute.

## Cache de certificats côté client

La CLI conserve dans la configuration une copie compressée des certificats émis, indexée par domaine de base. Elle permet à plusieurs machines de partager des certificats et sert d'inventaire hors ligne.

| Action | Commande |
|---|---|
| Récupérer depuis une machine | `rdc machine infra tls pull <machine>` |
| Envoyer vers une machine | `rdc machine infra tls push <machine>` |
| Récupérer pendant la vérification d'état | `rdc machine status <machine> --sync-certs` |
| Afficher le cache | `rdc machine infra tls status` |
| Supprimer les entrées périmées | `rdc config prune --certs-only` |

`rdc repo up` récupère automatiquement lorsque la copie en cache pour le domaine de base a plus de 6 heures. `rdc machine infra push` envoie le cache vers la machine, et le certificat à l'expiration la plus lointaine l'emporte. Chaque récupération élague les entrées de routes automatiques périmées et les certificats expirés depuis plus de 7 jours.

## Voir aussi

- [Réseau](/fr/docs/networking)
- [Labels de routage](/fr/docs/networking-labels)
- [DNS et ports](/fr/docs/networking-dns-ports)
- [Configuration d'une machine](/fr/docs/setup#infrastructure-configuration)
