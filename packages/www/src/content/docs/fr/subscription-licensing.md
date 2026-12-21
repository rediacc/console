---
title: "Abonnement et licences"
description: "Comment les offres, les emplacements de machine et les licences de dépôt s'articulent, et comment vérifier et actualiser les licences depuis la CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: fr
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Abonnement et licences

Les licences déterminent combien de machines un abonnement couvre et si un dépôt peut être créé, redimensionné ou sauvegardé. Trois éléments coopèrent. Le serveur de comptes signe les licences et suit l'utilisation. `rdc` sur le poste de travail demande les licences et les installe sur les machines par SSH. L'agent Rediacc de chaque machine valide localement la licence installée, sans appeler le serveur de comptes.

## Deux types de limite

- **Les licences flottantes** comptent les machines actives simultanément. Une machine détient un emplacement tant qu'elle crée, copie, déplace ou restaure un serveur, ou renouvelle une licence, et pendant les 5 heures qui suivent ; un rafraîchissement de licence qui ne change rien n'en détient aucun. À partir du 17 janvier 2027, chaque licence couvre jusqu'à 5 machines différentes par mois civil (UTC) ; sur une offre fournie gratuitement, ce chiffre est de 3 par emplacement de machine. Voir [Emplacements de machine et clusters](/fr/docs/subscription-licensing-slots).
- **Les licences de dépôt** sont des fichiers signés qui autorisent un dépôt sur une machine. Elles portent les limites de l'offre et une expiration. Voir [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations).

Les limites des offres proviennent d'une seule table du paquet partagé, et un test vérifie que les cellules des licences flottantes et des équipes de la [page des tarifs](/fr/pricing) correspondent à cette même table. Chaque licence flottante active une machine à la fois.

| Offre | Licences flottantes | Machines par licence | Taille du dépôt (Go) | Configurations par mois | Utilisateurs | Dépôts | CPU par machine | Prix mensuel par licence (USD) |
|---|---|---|---|---|---|---|---|---|
| Licence gratuite | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Gratuit |
| Gratuit | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Gratuit |
| Professional | De 1 à {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | De 1 à {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sans limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} et plus | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sans limite | Sans limite | Sans limite | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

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

- [Emplacements de machine et clusters](/fr/docs/subscription-licensing-slots)
- [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations)
- [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Installation sur site](/fr/docs/on-premise)
