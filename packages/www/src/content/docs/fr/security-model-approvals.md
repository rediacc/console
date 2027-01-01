---
title: "Modèle de sécurité : approbations, changement de clé et récupération"
description: "Pourquoi certaines commandes demandent un toucher sur la passkey, comment les autoriser jusqu'à 8 heures, l'effet d'un changement de clé et ce qui est récupérable."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: fr
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modèle de sécurité : approbations, changement de clé et récupération

Cette page couvre les passkeys qui déverrouillent et approuvent, les modes d'approbation des commandes dangereuses, le changement de clé et la récupération. Le modèle plus large figure dans [Modèle de sécurité](/fr/docs/security-model).

## Rôles des passkeys

| Rôle | Passkey | Usage |
|---|---|---|
| Clé de déverrouillage | Une passkey avec PRF : une clé de sécurité, un téléphone, le trousseau iCloud, Google Password Manager, 1Password | Ouvre la configuration |
| Clé d'approbation | N'importe quelle passkey, Bitwarden compris | Signe les approbations ; n'ouvre jamais la configuration |

Une même passkey remplit les deux rôles par défaut lorsqu'elle peut déverrouiller. Un membre ou l'organisation peut exiger une clé d'approbation distincte. Chaque membre conserve le code de récupération. Une clé d'approbation distincte sur un autre appareil est recommandée.

## Approbations

- **Mode sûr (par défaut).** Un toucher par commande dangereuse. Chaque approbation signe exactement cette commande et n'est valable qu'une fois.
- **Autorisation à risque.** L'organisation l'active (désactivée par défaut). Un membre l'active pour 15 minutes à 8 heures. Pendant ce temps, les commandes dangereuses s'exécutent sans qu'un toucher soit demandé, sauf les exceptions ci-dessous. Une bannière s'affiche tant qu'elle est active, et elle prend fin lorsque la configuration se verrouille.
- **Non couvert.** Les dépôts grand et les suppressions de dépôts entiers demandent aussi une approbation pendant que l'Autorisation à risque est activée, et l'Autorisation à risque ne couvre pas les commandes qu'une IA propose. L'IA vous demande votre accord avant certaines étapes, et d'autres étapes peuvent s'exécuter sans question.
- **Routines planifiées.** Les contrôles de sécurité, les sauvegardes et les contrôles de santé n'appliquent que les types de correction pré-approuvés par un administrateur, sur les machines et dépôts approuvés. Tout le reste attend une personne.

## Quelles commandes demandent une passkey

Dans la console web, ces commandes demandent une passkey. Toutes les autres s'exécutent sans. Un aperçu (`--dry-run`, ou une commande qui se limite à un aperçu tant que `--apply` n'est pas indiqué) ne change rien et ne nécessite aucune passkey.

| Domaine | Commandes |
|---|---|
| Dépôts | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Sauvegardes | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Machines | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Clusters et datastores | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Configuration et coffre | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Autres | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Certaines commandes la demandent seulement dans certains cas :

- **Sur un dépôt d'origine, pas sur une copie :** `repo merge` et `repo pull`.
- **Avec une option qui achète une machine :** `repo push --provision` et `repo migrate --provision`.
- **Avec une option qui supprime des données :** `ops up --discard-snapshots` et `ops up --discard-disks`.
- **Avec une option qui permet à une commande sur une machine d'en faire plus :** `machine repair --with-backup`, `machine repair --window-override` et `machine restart-services --include-docker`.
- **Avec un mot de passe pour la première connexion à une machine :** `machine add --password`.

La liste indique comment une commande est confirmée, et non que toutes les commandes peuvent s'exécuter dans la console web.

### rdc dans un terminal

Une organisation peut faire en sorte que `rdc` demande aussi une passkey dans un terminal. L'option est **Demander une clé d'accès dans le terminal**, sur la page Sécurité de l'organisation. Elle est activée au départ pour les organisations créées depuis la version 5.0.0, et désactivée au départ pour les plus anciennes. Un propriétaire ou un administrateur l'active après avoir confirmé son identité, et la désactive avec une passkey.

Tant que l'option est activée :

- `rdc` demande une passkey pour les mêmes commandes que la console web, et aussi lorsqu'une commande affiche un secret (`--reveal`) ou relie une configuration avec un secret de machine (`vault enable --machine-secret`).
- `rdc` affiche un lien et un code de correspondance. Ouvrez le lien dans un navigateur ou sur un téléphone, comparez le code et confirmez avec une passkey. La commande continue alors.
- Seule une configuration issue du coffre-fort demande une passkey. Une configuration qui n'est qu'un fichier sur un ordinateur n'en demande jamais.
- Un script, une planification et un ordinateur relié avec un secret de machine ne peuvent pas exécuter ces commandes, car personne n'est là pour répondre. `rdc` s'arrête aussitôt avec une erreur. Le seul moyen pour eux est de désactiver l'option pour toute l'organisation.
- Une personne sans passkey obtient aussitôt une erreur. Elle ajoute une passkey sur la page Coffre-fort et relance la commande. La personne qui est l'unique propriétaire de l'organisation et n'a pas de passkey fait d'abord la même chose, y compris pour désactiver l'option.

L'option protège contre les erreurs. Elle n'arrête pas quelqu'un qui détient un appareil volé : `rdc` avant la version 5.0.0 ne demande rien, et un rdc modifié peut omettre la question. Protégez les appareils avec le chiffrement du disque et un verrouillage d'écran, et retirez immédiatement un appareil perdu.

## Changement de clé

Changer la clé de l'organisation a quatre effets :

1. Chaque membre actuel dont l'administrateur a comparé le code reçoit la nouvelle clé.
2. Chaque configuration et son historique sont rechiffrés.
3. Le secret propre du serveur est remplacé.
4. Les membres retirés ne reçoivent rien.

Deux codes sont comparés par téléphone ou en personne : l'administrateur saisit le code de chaque membre, et chaque membre saisit le code du coffre avant l'utilisation de la nouvelle clé. Le serveur n'affiche aucun de ces codes. Une organisation peut aussi réinviter tous les membres après un changement de clé.

## Ce qui est récupérable

![Chemins de déverrouillage et de récupération](/img/security-unlock-recovery.svg)

| Situation | Récupération |
|---|---|
| Clé de déverrouillage perdue, clé d'approbation distincte disponible | Déverrouiller avec le kit de récupération, supprimer la clé perdue avec la clé d'approbation, puis ajouter une nouvelle clé de déverrouillage |
| Clé de déverrouillage perdue, aucune clé d'approbation | Déverrouiller avec le kit de récupération et déclarer la clé perdue sur la page **Emplacements de clés**. Elle peut être supprimée après 3 à 7 jours, puis ajouter une nouvelle clé de déverrouillage |
| Kit perdu | Le régénérer à partir d'une clé de déverrouillage valide ; l'ancienne impression cesse de fonctionner |
| Tout est perdu | Un propriétaire ou un administrateur ajoute de nouveau le membre |
| Le dernier détenteur de clés perd tout | Irrécupérable, c'est pourquoi le kit de récupération et un second détenteur de clés sont demandés |
| Membre retiré | Ses clés et ses tokens disparaissent aussitôt |

Le serveur refuse la suppression d'une clé de déverrouillage, le retrait d'un membre ou le départ d'un membre qui laisserait moins de deux détenteurs de clés et aucun code de récupération.

## Voir aussi

- [Modèle de sécurité](/fr/docs/security-model)
- [Avis de sécurité](/fr/docs/security-advisories#approvals)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
