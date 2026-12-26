---
title: "Modèle de sécurité : approbations, changement de clé et récupération"
description: "Les rôles des passkeys, comment les commandes dangereuses sont approuvées, ce qui se passe lorsque la clé de l'organisation change, et ce qui est récupérable."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: fr
sourceHash: "96b3df9a9269fc57"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Modèle de sécurité : approbations, changement de clé et récupération

Cette page couvre les passkeys qui déverrouillent et approuvent, les modes d'approbation des commandes dangereuses, le changement de clé et la récupération. Le modèle plus large figure dans [Modèle de sécurité](/fr/docs/security-model).

## Rôles des passkeys

| Rôle | Passkey | Usage |
|---|---|---|
| Clé de déverrouillage | Une passkey avec PRF : une clé de sécurité, un téléphone, le trousseau iCloud, Google Password Manager, 1Password | Ouvre la configuration |
| Clé d'approbation | N'importe quelle passkey, Bitwarden compris | Signe les approbations ; n'ouvre jamais la configuration |

Une même passkey remplit les deux rôles par défaut lorsqu'elle peut déverrouiller. Un membre ou l'organisation peut exiger une clé d'approbation distincte. Chaque membre conserve le code de récupération et une seconde clé de déverrouillage.

## Approbations

- **Mode sûr (par défaut).** Un toucher par commande dangereuse. Chaque approbation signe exactement cette commande et n'est valable qu'une fois.
- **Autorisation à risque.** L'organisation l'active (désactivée par défaut). Un membre l'active pour 15 minutes à 8 heures, une bannière s'affiche tant qu'elle est active, et elle prend fin lorsque la configuration se verrouille.
- **Non couvert.** Les dépôts grand et les suppressions de dépôts entiers demandent aussi une approbation pendant que l'Autorisation à risque est activée, et l'Autorisation à risque ne couvre pas les commandes qu'une IA propose. L'IA vous demande votre accord avant certaines étapes, et d'autres étapes peuvent s'exécuter sans question.
- **Routines planifiées.** Les contrôles de sécurité, les sauvegardes et les contrôles de santé n'appliquent que les types de correction pré-approuvés par un administrateur, sur les machines et dépôts approuvés. Tout le reste attend une personne.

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
| Appareil perdu | Déverrouiller avec la seconde clé de déverrouillage, puis ajouter un remplaçant |
| Clés de déverrouillage perdues | Déverrouiller avec le kit de récupération, puis enrôler une nouvelle clé de déverrouillage |
| Kit perdu | Le régénérer à partir d'une clé de déverrouillage valide ; l'ancienne impression cesse de fonctionner |
| Tout est perdu | Un propriétaire ou un administrateur ajoute de nouveau le membre |
| Le dernier détenteur de clés perd tout | Irrécupérable, c'est pourquoi une seconde clé de déverrouillage et un second détenteur de clés sont demandés |
| Membre retiré | Ses clés et ses tokens disparaissent aussitôt |

Le serveur refuse la suppression d'une clé de déverrouillage, le retrait d'un membre ou le départ d'un membre qui laisserait moins de deux détenteurs de clés et aucun code de récupération.

## Voir aussi

- [Modèle de sécurité](/fr/docs/security-model)
- [Avis de sécurité](/fr/docs/security-advisories#approvals)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
