---
title: "Ce dont chaque opération a besoin"
description: "Quelles opérations sur les dépôts exigent une licence valide, ce qui continue de fonctionner après la fin d'un abonnement, et comment les échecs de licence se rétablissent."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: fr
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Ce dont chaque opération a besoin

Une licence de dépôt lie un dépôt à une machine et à un abonnement. Les opérations sont vérifiées à l'un de quatre niveaux, et le niveau détermine ce qu'une licence expirée ou un abonnement échu arrête.

| Niveau | Opérations | Expiration vérifiée |
|---|---|---|
| Provisionnement | `repo create`, `repo fork`, `repo commit` | Oui, et une licence est d'abord émise |
| Complet | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, sauvegardes planifiées | Oui |
| Exploitation | `repo up`, `repo up --all`, `repo exec`, démarrage automatique au redémarrage | Non |
| Aucun | `repo down`, `repo delete`, listage et commandes en lecture seule | Aucune licence nécessaire |

Les signatures, la liaison à la machine et la liaison au dépôt sont imposées à chaque niveau. Seules les fenêtres de temps sont assouplies pour l'exploitation : une licence expirée ne peut donc jamais empêcher un dépôt de tourner ni de s'arrêter.

Une machine au-delà de la limite du forfait n'accepte aucun nouveau travail ; ce qui tourne continue. Voir [Machines et clusters](/fr/docs/subscription-licensing-slots).

## Après la fin d'un abonnement

Les dépôts en marche continuent de fonctionner. Deux règles s'appliquent à tout le reste :

- **Les opérations qui ont besoin du serveur de compte** s'arrêtent aussitôt, car le serveur refuse de signer : `create`, `fork` et tout rafraîchissement ou renouvellement.
- **Les opérations qui n'ont besoin que d'une licence valide installée** continuent jusqu'à son expiration définitive : `resize`, `expand` et le transfert de sauvegarde. La licence d'un dépôt expire définitivement 60 jours après la date de fin de l'abonnement. La licence d'un fork dure 7 jours au plus : les machines à forte activité de forks dépendent donc de l'[auto-renouvellement](/fr/docs/subscription-licensing-renewal).

Un abonnement échu arrête donc aussitôt la croissance de la flotte, et la croissance des dépôts existants après 60 jours.

## Machines hors ligne

La validation a lieu sur la machine : les commandes en cours n'ont donc besoin d'aucune connexion au serveur de compte. La vérification des signatures ne peut pas être désactivée. Une licence expirée doit être remplacée avant `resize` ou `expand`, depuis le poste de travail ou par le renouvellement automatique de la machine.

## Déplacer une VM

L'ID d'une machine dérive d'identifiants matériels et change lorsqu'un fournisseur migre une VM. Une licence est acceptée pendant 40 jours à compter du jour de son émission, même lorsque l'ID de la machine ne correspond plus. Un rafraîchissement dans ce délai la lie au nouvel ID. Sur un forfait fourni gratuitement à une organisation qui n'a jamais payé, ce délai est de 72 heures. Pendant ce délai, les dépôts continuent de tourner sans étape manuelle, et après le rafraîchissement la machine déplacée compte comme la même machine dans le [nombre de machines](/fr/docs/subscription-licensing-slots). Vérifiez avec `rdc machine status <machine> --system --licenses`.

## Reprise après des échecs

| Résultat | Comportement |
|---|---|
| `missing` | `rdc` autorise si nécessaire, actualise les licences et réessaie une fois. Normal à la première utilisation dans un datastore fraîchement forké |
| `expired` | `rdc` actualise les licences et réessaie une fois |
| `machine_mismatch` | Échoue ; réémettez depuis la machine actuelle |
| `repository_mismatch` | Échoue ; actualisez explicitement les licences avec `rdc plan refresh` |
| `identity_mismatch` | Échoue ; le dépôt ne correspond pas à la licence installée, par exemple un fichier copié d'un autre datastore |
| `invalid_signature`, `sequence_regression` | Échoue comme un problème d'intégrité |
| `cert_expired` | Toutes les opérations des niveaux Provisionnement et Complet échouent, alors que `repo up` et le démarrage automatique continuent de fonctionner. Renouvelez le certificat de délégation |
| `cert_invalid` | Échoue ; réémettez le certificat après avoir corrigé la limite violée |

Les cas en échec ne consomment pas d'appels de rafraîchissement ni d'émission du compte.

## Voir aussi

- [Abonnement et licences](/fr/docs/subscription-licensing)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Dépôts](/fr/docs/repositories)
