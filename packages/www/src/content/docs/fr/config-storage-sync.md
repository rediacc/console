---
title: Enrôlement et synchronisation du stockage de configuration
description: "Connecter la CLI au stockage de configuration, même sur un serveur sans navigateur (avec un secret de machine), lire hors ligne et restaurer des versions."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: fr
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Enrôlement et synchronisation

`rdc vault enable` connecte la configuration active de la CLI au magasin chiffré. Une fois connectée, la configuration se synchronise à chaque commande, les lectures fonctionnent hors ligne et les anciennes versions peuvent être restaurées.

## Connecter la CLI

1. Connectez-vous avec `rdc auth login`.
2. Exécutez `rdc vault enable`. La CLI affiche un lien et un **code d'appairage** comme `7KQ2-M9XD-P4RT`.
3. Ouvrez le lien dans un navigateur connecté au même compte et saisissez le code d'appairage affiché dans le terminal.
4. Déverrouillez avec une clé de déverrouillage.
5. La CLI stocke sa clé d'appareil dans le trousseau du système et signale la réussite.

La demande expire après 10 minutes, et Ctrl+C l'annule. La CLI et le navigateur ne communiquent jamais directement : cela fonctionne donc sur un serveur sans navigateur, dans WSL avec le navigateur sous Windows, ou avec un téléphone. Un lien qui a été échangé échoue à la comparaison du code d'appairage et rien n'est libéré.

Lorsque le magasin est vide, l'activation l'alimente à partir de la configuration locale et la relit pour prouver l'aller-retour. Lorsque la copie sur le serveur est encore vide, comme après la première configuration dans le portail, la CLI propose d'y téléverser la configuration locale. Lorsque le magasin a déjà du contenu, l'activation se réconcilie avec lui et s'interrompt en cas de divergence réelle, sauf si `--force` est passé. `--config-id <id>` rattache à une configuration existante.

## Machines sans interface

Un serveur ou un exécuteur de CI sans navigateur s'enrôle avec un secret de machine.

1. Créez le secret sur la page **Secrets de machine** pendant que le magasin est déverrouillé. Le secret `RM1-` est affiché une seule fois avec son ID et est limité à l'équipe sélectionnée dans le portail.
2. Créez un token d'API avec la portée `config:enroll` pour la même équipe. Le token d'une autre équipe ne peut pas enrôler ce secret.
3. Enrôlez :

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Le secret provient de `REDIACC_MACHINE_SECRET`, sinon de l'entrée standard, sinon d'une invite masquée, et n'est jamais un argument de ligne de commande. Un secret de machine agit comme le membre qui l'a créé. Le révoquer arrête les nouveaux enrôlements et ses tokens.

## Lectures et écritures hors ligne

- **Les lectures fonctionnent hors ligne** à partir d'un cache chiffré, avec un avertissement d'obsolescence qui nomme la version et l'heure du cache.
- **Les écritures exigent le serveur** et échouent de façon fermée. Une commande qui a réussi signifie que la modification est sur le serveur.
- **Les modifications concurrentes** depuis deux machines sont fusionnées par récupération, rejeu et envoi : une modification simultanée ailleurs n'est donc pas écrasée.
- **Une configuration locale** sans bloc `remote` fonctionne entièrement hors ligne.

## Cache local scellé

Une configuration dont le store distant est activé est scellée sur le disque par défaut. Chaque secret du fichier de cache est stocké sous forme de texte chiffré avec une clé aléatoire conservée dans le trousseau du système (Secret Service, Keychain, DPAPI ou le trousseau du noyau Linux). Les champs publics, comme les noms de machines et de dépôts, restent lisibles : les lister ne demande aucune clé.

- **Le scellement a lieu à la prochaine écriture.** Une configuration distante existante est scellée à son prochain enregistrement, y compris lors d'un rafraîchissement du cache, et sa copie `.bak` est écrasée par les octets scellés. Une configuration locale n'est pas scellée ainsi.
- **Mot de passe maître facultatif.** `rdc config master-password set` ajoute un mot de passe par-dessus la clé du trousseau, et `change` et `remove` le gèrent. Le mot de passe est lu depuis une invite ou depuis `--password-file`, jamais depuis une option avec valeur.
- **Désactiver le scellement.** `rdc config seal off` laisse une configuration non scellée, `rdc config seal on` la scelle de nouveau, et `rdc config seal status` affiche l'état.
- **Si la clé du trousseau est perdue**, par exemple après un redémarrage qui vide le trousseau du noyau Linux, la CLI récupère à nouveau la configuration depuis le store, la scelle sous une nouvelle clé et affiche un avis. Hors ligne, le listage fonctionne toujours et la lecture d'un secret demande `rdc vault refresh`. Le jeton d'API stocké n'est plus lisible après une perte de clé : exécuter `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` désactive le scellement.** La clé reposerait en clair à côté de la configuration, donc les écritures continuent sans scellement avec un avis, et `rdc config seal on` échoue.
- **Désactiver le store** avec `rdc vault disable` ou `--local` descelle la configuration et supprime l'entrée du trousseau.

## Ce qui est synchronisé

Tout ce que contient une configuration est synchronisé, sauf ces champs propres à l'appareil : `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` et `account.e2ePublicKey`.

## Versions et restauration

Le serveur conserve les 50 dernières versions de chaque configuration.

```bash
rdc vault versions
rdc vault restore <version>
```

Une restauration publie l'ancien contenu comme une nouvelle version au-dessus de la version actuelle, et chaque appareil la reçoit à sa prochaine récupération. `rdc vault status` affiche la connexion et `rdc vault disable` la déconnecte.

## Voir aussi

- [Stockage de configuration](/fr/docs/config-storage)
- [Clés et récupération](/fr/docs/config-storage-keys)
- [Structure de la configuration](/fr/docs/architecture-config)
