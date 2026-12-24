---
title: "Abonnement et licences"
description: "Comment les offres, les machines et les licences de dépôt s'articulent, et comment vérifier et actualiser les licences depuis la CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: fr
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# Abonnement et licences

Les licences déterminent combien de machines un abonnement couvre et si un dépôt peut être créé, redimensionné ou sauvegardé. Trois éléments coopèrent. Le serveur de comptes signe les licences et suit l'utilisation. `rdc` sur le poste de travail demande les licences et les installe sur les machines par SSH. L'agent Rediacc de chaque machine valide localement la licence installée, sans appeler le serveur de comptes.

## Deux types de limite

- **Les licences** couvrent des machines : jusqu'à 5 en même temps chacune. Une machine que vous ajoutez est gratuite pendant ses 7 premiers jours. Voir [Machines et clusters](/fr/docs/subscription-licensing-slots).
- **Les licences de dépôt** sont des fichiers signés qui autorisent un dépôt sur une machine. Elles portent les limites de l'offre et une expiration. Voir [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations).

Les limites des offres proviennent d'une seule table du paquet partagé, et un test vérifie que les cellules des licences flottantes et des équipes de la [page des tarifs](/fr/pricing) correspondent à cette même table.

| Offre | Licences flottantes | Machines | Taille du dépôt (Go) | Configurations par mois | Utilisateurs | Dépôts | CPU par machine |
|---|---|---|---|---|---|---|---|
| Licence gratuite | 1 | Sans limite de nombre | 3 | 0 | 1 | 1 | 16 |
| Gratuit | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | De 1 à {{limit:PROFESSIONAL.floatingMax}} | 5 par licence | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | De 1 à {{limit:BUSINESS.floatingMax}} | 5 par licence | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sans limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} et plus | 5 par licence | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sans limite | Sans limite | Sans limite |

La taille du dépôt et les configurations par mois d'Enterprise sont des valeurs par défaut qu'un devis Enterprise peut relever.

## Comment une commande de dépôt est placée sous licence

1. Connectez-vous avec `rdc auth login`.
2. Exécutez une commande de dépôt comme `rdc repo create` ou `rdc repo up`.
3. Si la licence requise est absente ou expirée, `rdc` en demande une nouvelle au serveur de comptes.
4. `rdc` écrit la licence signée sur la machine, qui la valide localement avant que l'opération continue.

Une première opération sous licence qui ne trouve aucune licence lance un transfert d'autorisation dans un terminal interactif : la CLI affiche une URL, tente d'ouvrir le navigateur et réessaie une fois après l'approbation. Les environnements non interactifs n'attendent jamais un navigateur. Ils ont besoin à la place d'un token limité :

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Définir `REDIACC_TOKEN` et `REDIACC_ACCOUNT_SERVER` dans l'environnement fonctionne aussi. Limitez le token aux opérations dont l'automatisation a besoin. Voir [La CLI et l'agent serveur](/fr/docs/rdc-vs-renet) pour la répartition entre le poste de travail et le serveur.

<a id="license-check"></a>

## Ce qu'envoie le contrôle de licence

`rdc` demande une licence au serveur de comptes quand une application est créée, copiée, déplacée ou restaurée. La machine la renouvelle elle-même, tous les 30 jours environ, ou tous les 4 jours environ pour une copie. Les applications en marche n'ont jamais besoin de ce contact.

| Envoyé | But | Conservé |
|---|---|---|
| Un code de machine : une empreinte de l'identifiant du matériel, de l'identifiant du système et des adresses des cartes réseau | Lier la licence à la machine et compter les machines | 13 mois après la dernière utilisation |
| Le nombre de CPU | Vérifier la taille de machine de l'offre | 400 jours |
| Les identifiants de l'application et de son original, s'il s'agit d'un original ou d'une copie, et la taille demandée | Émettre la bonne licence | Dans l'historique des licences, 13 mois après la dernière licence de l'application, ou aussi longtemps que l'historique si aucune organisation n'est enregistrée pour l'application. Le reste 400 jours |
| L'identifiant de l'application, conservé avec l'organisation à laquelle elle appartient | Restaurer à tout moment les données propres du client et protéger contre les abus | Tant que le compte existe, puis une somme de contrôle de l'identifiant, sans le compte, pendant 24 mois. Avec une Free License, l'identifiant n'a pas de date de fin : une seule licence de ce type par application |
| L'identifiant du stockage | Y lier la licence | 400 jours |
| Pour les applications qui ne tiennent pas sur un seul disque chiffré, comme Kubernetes : le type, la taille, l'heure de modification et les droits d'accès du stockage. Sinon, l'identifiant du disque chiffré | Repérer une licence utilisée ailleurs | Non conservé |
| Le compte connecté | Savoir qui l'a demandée | 400 jours |
| Si le travail est nouveau ou une restauration, et de quelle application | Une restauration n'attend jamais | Non conservé |
| Si `rdc` s'exécute pour un agent IA | La machine est enregistrée comme celle de l'agent | Aussi longtemps que la machine |
| Lors d'un renouvellement, la licence actuelle ou ses dates | Justifier le renouvellement et ignorer ce qui n'est pas encore dû | Non conservé |
| La version de `rdc` | Refuser les versions trop anciennes | Non conservé. Avec une Free License, 3 ans avec l'acceptation |
| Pour une Free License seulement, l'acceptation des Conditions | Preuve | 3 ans |

L'adresse IP n'est pas enregistrée avec une licence. Pour une Free License, une empreinte de cette adresse, calculée avec une clé, est conservée 72 heures.

Une demande de licence ne contient ni les noms des machines et des applications ni le contenu des fichiers. Séparément, `rdc` écrit le [journal d'activité](/fr/docs/account-security-activity) de votre organisation : les noms de la machine et de l'application, la commande, son résultat et un texte d'erreur, conservés trois mois. Avec [votre propre serveur de comptes](/fr/docs/on-premise), les machines ne parlent qu'à ce serveur.

## Essai et repli sur l'offre Gratuit

Les nouvelles inscriptions démarrent un essai gratuit de 14 jours sur Professional ou Business. Une carte bancaire est demandée à l'inscription, et le premier prélèvement n'a lieu qu'à la fin de l'essai : annuler avant ne coûte donc rien. Un essai est disponible par client.

L'offre Gratuit (un compte enregistré sans frais) est le palier permanent et n'est pas proposé comme choix d'inscription. Un compte y arrive lorsqu'un abonnement prend fin : un essai annulé, une offre payante annulée ou un paiement échoué. Les comptes créés avant le modèle d'essai conservent leur accès à l'offre Gratuit. Les dépôts en marche continuent de fonctionner après la fin d'un abonnement. Voir [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations) pour ce qui s'arrête et quand.

Les comptes du canal Edge fonctionnent sur l'offre Gratuit avec des limites doublées et ne peuvent pas acheter d'offres payantes. Voir [Canaux de publication](/fr/docs/release-channels).

## Vérifier et actualiser les licences

Affichez l'état de l'abonnement, ou celui d'une machine :

```bash
rdc plan status
rdc plan status -m <machine>
```

Actualisez la licence d'un dépôt sur une machine :

```bash
rdc plan refresh -m <machine> --repo <repo>
```

La référence `--repo` doit se résoudre dans la configuration locale de `rdc`. Un dépôt présent sur la machine mais absent de la configuration est signalé comme un échec. Pour les détails de la licence installée, y compris l'état du renouvellement, exécutez `rdc machine status <machine> --licenses`.

## Licences d'évaluation

L'onglet Essais des paramètres du compte (**/account/eval-licenses**) liste les licences d'évaluation émises à l'organisation, généralement par un partenaire de Rediacc qui mène une preuve de concept. Chaque ligne affiche l'édition, la date d'émission, l'expiration avec les jours restants et le statut. **Télécharger** enregistre le fichier de licence d'une évaluation active et est désactivé après l'expiration. L'expiration est un arrêt définitif. Les alertes par e-mail suivent la préférence d'expiration des évaluations dans [Notifications du portail et e-mails](/fr/docs/portal-notifications).

## Voir aussi

- [Machines et clusters](/fr/docs/subscription-licensing-slots)
- [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations)
- [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Installation sur site](/fr/docs/on-premise)
