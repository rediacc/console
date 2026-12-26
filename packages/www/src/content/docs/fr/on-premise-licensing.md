---
title: "Licences sur site"
description: "Comment un serveur sur site est placé sous licence avec un certificat de délégation, et comment l'appliquer, le renouveler et le dépanner."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: fr
sourceHash: "1b2e28f4417b433d"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Licences sur site

Un serveur sur site émet des licences localement sous un certificat de délégation signé en amont. Le certificat autorise la propre clé de signature du serveur et la maintient dans les limites du forfait de l'abonnement. La conception cryptographique est décrite dans [Chaîne de licences et délégation](/fr/docs/license-chain). Cette page couvre l'exploitation.

## Un abonnement, une installation

Un abonnement détient au plus un certificat de délégation actif. Chaque installation applique ses limites sur son propre registre local : un second certificat multiplierait donc le quota sans moyen de le réconcilier. Des environnements séparés comme la préproduction, la reprise après sinistre ou une autre région ont besoin d'un abonnement chacun. Créer un second certificat actif est refusé, en nommant le certificat existant et en proposant de renouveler (ce qui préserve la chaîne) ou de révoquer et recréer (ce qui la réinitialise).

## Comment le certificat arrive

L'installation génère les clés de signature sur la machine, et le compte connecté émet un certificat pour cette clé précise. L'installation a besoin d'une connexion qui peut émettre des certificats de délégation. Une connexion plus ancienne ou un membre sans cette portée est invité à relancer `rdc auth login` en tant que propriétaire ou administrateur avec la 2FA. Les certificats peuvent aussi être créés dans le portail sous **Certificats**. Pour les machines sans route vers le serveur de compte, voir [Sur site hors ligne et CLI](/fr/docs/on-premise-offline).

## Remplacer ou renouveler un certificat

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

La commande remet le certificat au serveur en marche, qui le vérifie et répond. Un serveur ayant un accès HTTPS sortant vers le serveur de compte renouvelle automatiquement à l'approche de l'expiration, avec un token réservé au renouvellement créé pendant l'installation. Un renouvellement en échec conserve le certificat actuel jusqu'à son expiration et réessaie plus tard.

## Quand un certificat est refusé

Le serveur refuse au démarrage un certificat mal formé, émis pour une autre clé ou non signé par Rediacc. Il le met alors de côté, continue de fonctionner et ne signe aucune licence : une demande de licence reçoit la réponse 503 `DELEGATION_CERT_REFUSED`, et `rdc server status` affiche `cert REFUSED (reason)`. L'état affiche aussi le forfait gratuit, mais dans cette situation le serveur peut seulement transmettre à Rediacc des demandes de licences gratuites, ce qui exige une connexion internet. Exécutez `rdc server cert apply` avec un certificat valide pour réparer.

Un certificat expiré reste chargé, mais le serveur ne signe aucune licence avec lui. Une demande de licence reçoit la réponse 503 `DELEGATION_CERT_EXPIRED`. Les machines rejettent aussi les licences émises auparavant sous le même certificat. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` et les sauvegardes planifiées s'arrêtent jusqu'à ce qu'un certificat valide soit appliqué et que les licences soient renouvelées. `repo up`, `repo exec`, `repo down` et le démarrage automatique après un redémarrage fonctionnent toujours, et les services en marche continuent.

| Motif | Cause |
|---|---|
| `malformed` | Le fichier n'est pas un certificat valide |
| `bad-signature` | Non signé par la clé amont configurée |
| `wrong-key` | Émis pour une autre clé que celle de ce serveur |
| `expired` | Déjà au-delà de sa validité |
| `not-newer` | Pas plus récent que le certificat en vigueur |
| `other-subscription` | Appartient à un autre abonnement |
| `chain-ahead`, `chain-fork` | Ne correspond pas au registre d'émission local du serveur |
| `no-upstream-key` | Le serveur n'a pas de clé amont pour vérifier |

## Propriétés de sécurité

Le modèle de délégation protège contre les licences falsifiées (le serveur ne signe que dans les limites du forfait), le partage de certificats entre déploiements (un certificat renouvelé ne convient qu'à la chaîne du serveur qui l'a demandé), le contournement du quota par plusieurs installations (un certificat par abonnement) et le retour en arrière de la chaîne. Le token de renouvellement n'accorde que le renouvellement.

Il ne protège pas contre la fuite de la clé privée sur site, qui peut signer des licences jusqu'à l'expiration du certificat. Révoquez le certificat, émettez-en un nouveau pour une nouvelle clé et considérez comme suspectes les licences signées par l'ancienne clé. La clé maîtresse amont est la racine de confiance.

## Voir aussi

- [Installation sur site](/fr/docs/on-premise)
- [Sur site hors ligne et CLI](/fr/docs/on-premise-offline)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Abonnement et licences](/fr/docs/subscription-licensing)
