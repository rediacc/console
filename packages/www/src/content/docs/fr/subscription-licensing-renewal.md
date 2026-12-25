---
title: "Renouvellement des licences sur les machines"
description: "Comment les machines renouvellent leurs propres licences pour des sauvegardes sans surveillance, et comment lire une sauvegarde bloquée."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: fr
sourceHash: "eae778938efb6be3"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Renouvellement des licences sur les machines

Les sauvegardes planifiées s'exécutent sans surveillance et ont besoin d'une licence qui n'a pas expiré. La licence d'un fork dure 7 jours au plus, et les machines ne détiennent aucun identifiant de compte. L'auto-renouvellement comble cet écart : une machine renouvelle à partir de sa propre licence installée, sans token ni connexion.

## Comment fonctionne le renouvellement

Chaque licence enregistre l'adresse du serveur de compte qui l'a signée. La machine présente sa licence installée à ce serveur, qui vérifie sa propre signature et renvoie une licence neuve avec une nouvelle validité. La machine l'installe et la revalide. Une machine qui dépend de deux serveurs de compte renouvelle auprès de chacun. Le renouvellement relie aussi de nouveau la licence à la machine après une migration de VM.

Chaque sauvegarde planifiée tente d'abord un renouvellement. La tentative est faite au mieux : un refus, un problème réseau ou un agent Rediacc plus ancien n'empêche donc jamais la sauvegarde elle-même. Les licences peuvent aussi être actualisées à la main depuis le poste de travail :

```bash
rdc plan refresh -m <machine>
```

Si vous êtes connecté, la commande récupère à nouveau les licences de la machine depuis le compte. Sans connexion, la machine renouvelle elle-même celles de ses licences qui doivent l'être, comme avant une sauvegarde.

Un dépôt expiré ne bloque pas les autres sur la même machine.

## Pourquoi un renouvellement est refusé

| Cause | Solution |
|---|---|
| L'abonnement est échu, suspendu ou au-delà de son délai de grâce | Facturation. Le renouvellement reprend dès que l'abonnement est actif |
| Le certificat de délégation a expiré ou a été révoqué | Renouvelez le certificat sur le serveur sur site |
| La machine ne correspond plus et la grâce de 40 jours est écoulée | Réémettez depuis la machine actuelle |

Un renouvellement n'est jamais refusé à cause du nombre de machines, ni parce qu'une machine a été retirée.

Un renouvellement refusé laisse la licence installée intacte, et la machine continue de fonctionner avec elle jusqu'à son expiration définitive.

## Lire une sauvegarde bloquée

Lorsque les licences refusent une sauvegarde, la machine l'enregistre. Vérifiez avec :

```bash
rdc machine status <machine> --licenses
```

La colonne `backups` affiche `BLOCKED` avec le motif, et le même texte est affiché sous le tableau comme une erreur. La colonne `renewed` affiche le résultat du dernier renouvellement sans surveillance, y compris le code de refus du serveur, qui distingue un problème de facturation d'un problème de certificat. Un renouvellement réussi ou une sauvegarde qui passe son contrôle efface le marqueur. Rien n'est à acquitter.

## Voir aussi

- [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations)
- [Machines et clusters](/fr/docs/subscription-licensing-slots)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
