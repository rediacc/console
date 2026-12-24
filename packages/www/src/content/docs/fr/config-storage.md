---
title: Stockage de configuration
description: "Synchronisation chiffrée de la configuration de la CLI entre appareils et membres d'une équipe, avec clés de déverrouillage, approbations et configurations par équipe"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: fr
sourceHash: "daf20c1e0a4bccaf"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Stockage de configuration

Le stockage de configuration garde les configurations de la CLI d'une organisation synchronisées entre appareils et membres de l'équipe. Les configurations sont chiffrées sur l'appareil avant l'envoi : le serveur ne stocke donc que du texte chiffré et ne détient jamais de clé qui en ouvre une. La page [Sécurité](/fr/docs/config-storage-security) précise ce que cela protège et ce que cela ne protège pas.

## Comment cela fonctionne

- **Clé d'organisation.** Une seule clé chiffre les configurations de toutes les équipes. Chaque membre détient une copie scellée.
- **Clés de déverrouillage.** Une passkey PRF ou le code de récupération. N'importe laquelle ouvre la configuration.
- **Clés d'approbation.** N'importe quelle passkey. Elle signe les commandes dangereuses et n'ouvre jamais la configuration.

Le déverrouillage est propre à chaque appareil. Après un déverrouillage, le travail quotidien avec la CLI ne demande aucun toucher de passkey.

## Mise en place

Prérequis : authentification à deux facteurs sur le compte, un fournisseur de passkeys avec prise en charge PRF (ou un téléphone via QR), et Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+.

1. Ouvrez **Stockage de configuration** dans la barre latérale du portail et cliquez sur **Configurer le stockage de configuration**.
2. Enregistrez une clé de déverrouillage et cliquez sur **Créer le magasin de configuration**.
3. Enregistrez le **kit de récupération**. La mise en place ne se termine pas sans lui.
4. Ajoutez une seconde clé de déverrouillage, pour que la perte d'un appareil ne bloque pas l'accès.
5. Connectez la CLI :

```bash
rdc vault enable
```

La commande affiche un lien et un code d'appairage. Ouvrez le lien dans un navigateur connecté au même compte, confirmez le code et déverrouillez. Les détails sont dans [Enrôlement et synchronisation](/fr/docs/config-storage-sync).

## Clés de déverrouillage et clés d'approbation

Par défaut, une même passkey remplit les deux rôles quand elle peut déverrouiller. Un membre ou toute l'organisation peut exiger une clé d'approbation distincte. La compatibilité des passkeys et le kit de récupération sont décrits dans [Clés et récupération](/fr/docs/config-storage-keys).

## Approbations

Une commande dangereuse modifie ou supprime des données sur une machine ou un dépôt.

- **Mode sûr (par défaut).** Chaque commande dangereuse demande un toucher de la clé d'approbation, valable une seule fois pour cette commande.
- **Dangerously allow.** Désactivé par défaut. Un propriétaire ou un administrateur l'active pour l'organisation, puis un membre l'active pour une durée de 15 minutes à 8 heures. Une bannière s'affiche jusqu'à la fin.
- **Non couvert.** Les dépôts grand et les suppressions de dépôts entiers demandent aussi une approbation pendant que Dangerously allow est activé, et Dangerously allow ne couvre pas les commandes qu'une IA propose.

## Configurations par équipe

Un paramètre de l'organisation détermine combien de configurations une équipe peut détenir. Un propriétaire ou un administrateur le modifie sur la page Stockage de configuration après avoir confirmé son identité.

| Paramètre | Comportement |
|---|---|
| **Une** (par défaut) | Chaque équipe détient une seule configuration. |
| **Plusieurs** | Une équipe peut en détenir plus d'une. |

- Les organisations qui détenaient déjà plusieurs configurations pour une équipe démarrent sur **Plusieurs**. Revenir à **Une** est refusé tant qu'une équipe détient plus d'une configuration.
- La première configuration d'une équipe est sa configuration **par défaut**, et la console l'ouvre. Supprimer la configuration par défaut promeut la plus ancienne configuration restante de l'équipe.
- Avec **Une**, `rdc vault enable` sur une équipe qui a déjà une configuration propose de s'y rattacher. Sans terminal, la commande se termine par une erreur qui nomme l'ID de la configuration. Relancez avec `--config-id <id>` pour vous y rattacher.

## Nommer les configurations

Une configuration peut porter un nom, par exemple `prod-eu`. Le nom est chiffré dans le navigateur ou la CLI avant l'envoi, si bien que le serveur ne stocke que du texte chiffré et ne le lit jamais. Les noms sont uniques au sein d'une équipe, comparés sans tenir compte de la casse ni des espaces en trop, et comptent de 1 à 64 caractères. Une configuration sans nom affiche son ID court.

```bash
rdc vault enable --name prod-eu
```

- **Nom existant.** La CLI se rattache à la configuration de ce nom dans l'équipe, sans invite.
- **Nouveau nom.** La CLI crée une configuration portant ce nom.
- **Nom déjà pris.** La commande se termine et nomme l'ID de la configuration existante. Choisissez un autre nom, ou passez `--config-id <id>` pour vous rattacher.
- **Par défaut.** Sans `--name`, le nom de la configuration locale est utilisé.

Dans le portail, **Name it** donne un nom à une configuration qui n'en a pas, et un renommage le modifie. Un changement de clé rechiffre chaque nom.

## Modifications des autres membres

Quand un autre membre fait un push, le portail apprend l'existence de la nouvelle version en cinq minutes, ou immédiatement au retour du focus, et chaque lecteur voit qui l'a écrite.

- **Toast.** Un portail déverrouillé charge seul la version plus récente et affiche un toast tel que `v43 by <name>, 2 min ago: machines/x changed`, avec les deux premiers chemins modifiés et le nombre des autres.
- **Verrouillé.** Un portail verrouillé ne charge rien et affiche `Config changed (v43 by <name>). Unlock to load.`, une fois par version.
- **Fusion dans l'éditeur.** L'éditeur de configuration n'écrase jamais les modifications non enregistrées. Il affiche une bannière signalant qu'une version plus récente existe et fusionne à l'enregistrement : les modifications de champs différents se combinent, et un champ modifié des deux côtés est listé pour que chaque ligne garde la modification locale ou prenne l'autre version. L'enregistrement reste désactivé tant que chaque ligne n'est pas tranchée et que le résultat ne passe pas la vérification du schéma.
- **CLI.** `rdc vault status` affiche la version en cache et celle du serveur, avec l'auteur et l'heure. Hors ligne, il affiche `serverVersion: unknown`. Un push qui entre encore en conflit après trois tentatives indique la version du serveur et son auteur, et renvoie à `rdc vault refresh`.

## Isolation par équipe

Un propriétaire de l'organisation peut donner à chaque équipe son propre magasin de configurations et sa propre clé. Le propriétaire confirme avec une passkey, puis garde la page ouverte pendant que le navigateur déplace chaque version enregistrée des configurations de chaque équipe sous la nouvelle clé de cette équipe. Un kit de récupération s'affiche une seule fois à la fin et ouvre chaque nouveau magasin. Quiconque détenait la clé de l'organisation avant le changement la conserve, de sorte que ce qu'il a déjà capturé reste lisible ; l'isolation protège ce qui est écrit ensuite.

## Pas encore disponible

Le choix d'une autre configuration par défaut depuis le portail n'est pas encore disponible. Tant que l'isolation par équipe n'est pas activée, les configurations de toutes les équipes partagent une même clé d'organisation, et le cloisonnement par équipe est un contrôle d'accès côté serveur plutôt qu'une isolation cryptographique.

## Voir aussi

- [Clés et récupération](/fr/docs/config-storage-keys), passkeys, kit de récupération, membres et changement de clé
- [Enrôlement et synchronisation](/fr/docs/config-storage-sync), enrôlement sans interface, lectures hors ligne, versions
- [Sécurité](/fr/docs/config-storage-security), protection, limites et dépannage
- [Modèle de sécurité](/fr/docs/security-model), qui peut voir quoi
- [Console web](/fr/docs/web-console), déverrouillage dans le navigateur
