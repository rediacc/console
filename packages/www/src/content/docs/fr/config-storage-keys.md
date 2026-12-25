---
title: Clés et récupération du stockage de configuration
description: "Clés de déverrouillage, clés d'approbation, kit de récupération, membres et changement de la clé d'organisation"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: fr
sourceHash: "aa2478f77b49d40d"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Clés et récupération

Chaque membre ouvre la configuration avec ses propres clés de déverrouillage et approuve les commandes dangereuses avec une clé d'approbation. Cette page couvre les types de clés, le kit de récupération, la gestion des membres et le changement de la clé d'organisation. Pour la mise en place, voir [Stockage de configuration](/fr/docs/config-storage).

## Types de clés

| Rôle | Quelles passkeys | Ce qu'elle fait |
|---|---|---|
| **Clé de déverrouillage** | Une passkey qui produit un secret PRF | Ouvre la configuration |
| **Clé d'approbation** | N'importe quelle passkey | Signe les approbations de commandes dangereuses |
| **Code de récupération** | Code `RC1-` du kit de récupération | Ouvre la configuration quand aucune passkey n'est à portée de main |

Une organisation qui veut un déverrouillage uniquement matériel active la politique **passkey obligatoire**, qui n'autorise que les passkeys et les codes de récupération. Les clés de déverrouillage s'ajoutent et se retirent sur la page Stockage de configuration sans rien rechiffrer.

## Compatibilité des passkeys

| Fournisseur | Clé de déverrouillage | Clé d'approbation |
|---|:---:|:---:|
| YubiKey et autres clés de sécurité FIDO2 | Oui | Oui |
| Trousseau iCloud (macOS 15+, iOS 18+) | Oui | Oui |
| Google Password Manager | Oui | Oui |
| 1Password, Dashlane | Oui | Oui |
| Extension Bitwarden | Non | Oui |
| Windows Hello | Non | Oui |

Un poste de travail sans authentificateur PRF local peut utiliser un téléphone : le navigateur affiche un code QR et le téléphone approuve la demande. Le PRF hybride exige iOS 18.4+ ou un Android récent.

## Kit de récupération

Chaque membre reçoit à l'enrôlement un kit contenant le nom du magasin, l'e-mail du compte, le code, un QR du code et les étapes de récupération. Un contrôle d'enregistrement demande les 4 derniers caractères du code ou le scan de son QR avant que l'enrôlement continue. L'utilisation du code de récupération prévient tous les membres du magasin, et le membre conserve ensuite le code ou le remplace.

## Protection contre le verrouillage

Le serveur refuse de supprimer une clé de déverrouillage, de retirer un membre ou d'accepter le départ d'un membre lorsque cela laisserait moins de deux détenteurs de clés et aucun code de récupération. Les secrets de machine et les autorisations d'agent ne comptent pas comme détenteurs de clés. Si le dernier détenteur de clés perd toutes ses clés de déverrouillage et le kit, le magasin ne peut pas être récupéré.

## Membres

Gérez les membres dans **Stockage de configuration → Membres**.

1. **Ajouter.** Le nouveau membre crée une paire de clés dans le navigateur, et le navigateur déverrouillé d'un administrateur scelle la clé d'organisation pour lui.
2. **Vérifier.** Avant le partage de la clé, le membre lit le code affiché sur son propre écran, par téléphone ou en personne, et l'administrateur le saisit. L'administrateur lit ensuite le code du coffre, et le membre le saisit avant d'ouvrir la clé. Les deux codes figurent sur la page des méthodes de déverrouillage.
3. **Retirer.** Les clés et les tokens du membre sont supprimés aussitôt. L'authentification à deux facteurs et une nouvelle authentification sont exigées.

## Changer la clé d'organisation

Utilisez la page Stockage de configuration ou exécutez :

```bash
rdc vault rotate-key
```

- La nouvelle clé va à chaque membre dont l'administrateur a saisi le code. Chacun d'eux saisit, au prochain déverrouillage, le code du coffre lu par l'administrateur. Les autres sont invités à nouveau.
- Un administrateur qui déverrouille avec une clé d'accès enregistre d'abord un nouveau kit de récupération. L'ancien reste valable jusqu'à la fin du changement.
- Chaque configuration, son historique et sa politique sont rechiffrés.
- Les membres retirés ne reçoivent rien.
- Les secrets de machine et les autorisations d'agent prennent fin et doivent être émis de nouveau.

Une organisation peut choisir à la place **réinviter après un changement de clé** : la nouvelle clé n'est remise qu'à l'administrateur, et chaque autre membre rejoint de nouveau par une invitation.

## Voir aussi

- [Stockage de configuration](/fr/docs/config-storage)
- [Sécurité](/fr/docs/config-storage-security)
- [Modèle de sécurité](/fr/docs/security-model)
