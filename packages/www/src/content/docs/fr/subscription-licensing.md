---
title: "Abonnement et licences"
description: "Comment les forfaits, les machines et les licences de dépôt s'articulent, et comment vérifier et actualiser les licences depuis la CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: fr
sourceHash: "bbce4734116655b2"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Abonnement et licences

Les licences déterminent combien de machines un abonnement couvre et si un dépôt peut être créé, redimensionné ou sauvegardé. Trois éléments coopèrent. Le serveur de compte signe les licences et suit l'utilisation. `rdc` sur le poste de travail demande les licences et les installe sur les machines par SSH. L'agent Rediacc de chaque machine valide localement la licence installée, sans appeler le serveur de compte.

## Deux types de limite

- **Les licences** couvrent des machines : chaque licence couvre jusqu'à 5 machines en même temps. Une machine que vous ajoutez est gratuite pendant ses 7 premiers jours. Voir [Machines et clusters](/fr/docs/subscription-licensing-slots).
- **Les licences de dépôt** sont des fichiers signés qui autorisent un dépôt sur une machine. Elles portent les limites du forfait et une expiration. Voir [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations).

Les limites des forfaits proviennent d'une seule table du paquet partagé, et un test vérifie que les cellules des licences et des équipes de la [page des tarifs](/fr/pricing) correspondent à cette même table. Le forfait Enterprise est vendu par un partenaire certifié dans le pays du client, ou directement par Rediacc.

| Forfait | Licences | Machines | Taille du dépôt (Go) | Configurations par mois | Utilisateurs | Dépôts | CPU par machine |
|---|---|---|---|---|---|---|---|
| Licence gratuite | 1 | Sans limite de nombre | 3 | 0 | 1 | 1 | 16 |
| Gratuit | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | De 1 à {{limit:PROFESSIONAL.floatingMax}} | 5 par licence | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} par licence | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | De 1 à {{limit:BUSINESS.floatingMax}} | 5 par licence | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} par licence | Sans limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} et plus | 5 par licence | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} par licence | Sans limite | Sans limite | Sans limite |

La taille du dépôt et les configurations par mois d'Enterprise sont des valeurs par défaut qu'un devis Enterprise peut relever.

## Comment une commande de dépôt est placée sous licence

1. Connectez-vous avec `rdc auth login`.
2. Exécutez une commande de dépôt comme `rdc repo create` ou `rdc repo up`.
3. Si la licence requise est absente ou expirée, `rdc` en demande une nouvelle au serveur de compte.
4. `rdc` écrit la licence signée sur la machine, qui la valide localement avant que l'opération continue.

Une première opération sous licence qui ne trouve aucune licence lance un transfert d'autorisation dans un terminal interactif : la CLI affiche une URL, tente d'ouvrir le navigateur et réessaie une fois après l'approbation. Les environnements non interactifs n'attendent jamais un navigateur. Ils ont besoin à la place d'un token limité :

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Définir `REDIACC_TOKEN` et `REDIACC_ACCOUNT_SERVER` dans l'environnement fonctionne aussi. Limitez le token aux opérations dont l'automatisation a besoin. Voir [La CLI et l'agent serveur](/fr/docs/cli-and-server-agent) pour la répartition entre le poste de travail et le serveur.

<a id="license-check"></a>

## Ce qu'envoie le contrôle de licence

`rdc` demande une licence au serveur de compte quand une application est créée, copiée, déplacée ou restaurée. La machine la renouvelle elle-même, tous les 30 jours environ, ou tous les 4 jours environ pour une copie. La licence sans compte se renouvelle toutes les 48 heures. Les applications en marche n'ont jamais besoin de ce contact.

| Envoyé | But | Conservé |
|---|---|---|
| Un code de machine : une empreinte de l'identifiant du matériel, de l'identifiant du système et des adresses des cartes réseau | Lier la licence à la machine et compter les machines | 13 mois après la dernière utilisation |
| Le nombre de CPU | Vérifier la taille de machine du forfait | 400 jours |
| Les identifiants de l'application et de son original, s'il s'agit d'un original ou d'une copie, et la taille demandée | Émettre la bonne licence | Dans l'historique des licences, 13 mois après la dernière licence de l'application, ou aussi longtemps que l'historique si aucune organisation n'est enregistrée pour l'application. Le reste 400 jours |
| L'identifiant de l'application, conservé avec l'organisation à laquelle elle appartient | Restaurer à tout moment les données propres du client et protéger contre les abus | Tant que le compte existe, puis une somme de contrôle de l'identifiant, sans le compte, pendant 24 mois. Avec une Free License, l'identifiant n'a pas de date de fin : une seule licence de ce type par application |
| L'identifiant du stockage | Y lier la licence | 400 jours |
| Pour les applications qui ne tiennent pas sur un seul disque chiffré, comme Kubernetes : le type, la taille, l'heure de modification et les droits d'accès du stockage. Sinon, l'identifiant du disque chiffré | Repérer une licence utilisée ailleurs | Non conservé |
| Le compte connecté | Savoir qui l'a demandée | 400 jours |
| Si le travail est nouveau ou une restauration, et de quelle application | Une restauration n'attend jamais | Non conservé |
| Si `rdc` s'exécute pour un agent IA | La machine est enregistrée comme celle de l'agent | Aussi longtemps que la machine |
| Lors d'un renouvellement, la licence actuelle ou ses dates | Justifier le renouvellement et ignorer ce qui n'est pas encore dû | Non conservé |
| La version de `rdc` | Refuser les versions trop anciennes | Non conservé. Avec une Free License, 3 ans avec l'acceptation |
| Pour une Free License seulement, l'acceptation des Conditions et la déclaration sur les pays fermés | Preuve | L'acceptation 3 ans, la déclaration 5 ans à compter de la fin de l'année où elle a été faite |

L'adresse IP n'est pas enregistrée avec une licence. Pour une Free License, une empreinte de cette adresse, calculée avec une clé, est conservée 72 heures. Le pays de l'adresse décide si une nouvelle licence y est possible. Nous conservons ce pays aussi longtemps que la déclaration. Voir [Pays fermés](/fr/docs/installation#closed-countries).

Une demande de licence ne contient ni les noms des machines et des applications ni le contenu des fichiers. Séparément, `rdc` écrit le [journal d'activité](/fr/docs/account-security-activity) de votre organisation : les noms de la machine et de l'application, la commande, son résultat et un texte d'erreur, conservés trois mois. Avec [votre propre serveur de compte](/fr/docs/on-premise), les machines ne parlent qu'à ce serveur.

## Comment les forfaits payants commencent, se renouvellent et se terminent

Les forfaits payants démarrent immédiatement et sont facturés. Le paiement est dû sous 14 jours, et un compte dont la facture reste impayée environ 7 jours après revient au forfait déjà payé ou, à défaut, à un forfait gratuit. La première licence d'un professionnel qui commande une année dans le portail de compte et ne nous a jamais payé de facture commence avec une date de fin plus proche, que la page de commande indique. Le paiement lui donne la durée complète à compter du premier jour. Il n'y a pas d'essai des forfaits payants. Un partenaire Rediacc certifié peut délivrer une licence de test à un client qui envisage sérieusement Enterprise : 30 jours au plus, sur 10 machines au plus, une seule fois par client.

Un forfait mensuel se renouvelle par facture. La facture du mois suivant arrive 14 jours avant la fin du mois payé et est à régler au plus tard son dernier jour. Les propriétaires et les administrateurs reçoivent des rappels par e-mail. À partir de l'échéance, le portail leur montre aussi ce qui reste à payer, les coordonnées bancaires et le jour où le forfait changerait.

Le forfait annuel d'un professionnel se renouvelle lui aussi par facture. Un e-mail envoyé 60 jours avant indique le prix de l'année suivante. La facture arrive 30 jours avant la fin de l'année payée et est à régler au plus tard son dernier jour. Le forfait annuel d'un particulier prend fin au bout d'un an : un e-mail arrive environ un mois avant, et le même forfait peut alors être commandé à nouveau sans perdre de jours payés.

Lorsque les Conditions d'utilisation changent, un forfait payé se poursuit selon la version acceptée jusqu'à la fin de la période payée. La période suivante est facturée dès qu'un propriétaire ou un administrateur a accepté la nouvelle version.

Le forfait Gratuit (un compte enregistré sans frais) est le point de départ de chaque nouveau compte et le palier permanent. Un compte y revient lorsqu'un abonnement payant prend fin, par résiliation ou à cause d'une facture impayée. Les dépôts en marche continuent de fonctionner après la fin d'un abonnement. Voir [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations) pour ce qui s'arrête et quand.

Les canaux Edge et Stable ont le même compte, les mêmes forfaits et les mêmes limites. Voir [Canaux de publication](/fr/docs/release-channels).

## Commandes, prix et TVA

La page de commande demande qui commande : une entreprise, un organisme public ou une autre organisation, ou bien un particulier. Au-dessus du bouton de commande, elle affiche le forfait, le nombre de licences, la période de facturation, le prix, la TVA et la date à laquelle le forfait se renouvelle ou prend fin. Le pays de facturation décide de la devise : l'euro dans l'Union européenne, en Islande, au Liechtenstein, en Norvège, en Suisse, au Royaume-Uni, en Andorre, à Monaco, à Saint-Marin et au Vatican, le dollar américain partout ailleurs. Lorsqu'un pays a plus d'une devise, la page de commande et le menu **Lieu et langue** proposent le choix. Le prix vient alors de la liste de cette devise, et la TVA du pays de facturation. Une période payée garde sa devise. Les factures se paient par virement bancaire.

| Qui commande | Prix affiché | TVA sur la facture |
|---|---|---|
| Entreprise d'un autre pays de l'UE, numéro de TVA confirmé | Hors TVA | Aucune, l'entreprise la déclare elle-même (autoliquidation) |
| Entreprise hors de l'UE | Hors TVA | Aucune, sauf si la loi du pays ou de l'État nous oblige à y facturer une taxe ; affichée avant la commande |
| Toute autre entreprise | Hors TVA | Ajoutée, et affichée avant la commande |
| Particulier dans l'UE | Prix total TVA comprise | Comprise, et indiquée sur la facture |
| Particulier hors de l'UE | Prix total | La taxe de ce pays, lorsqu'elle est due, indiquée sur la facture |

Les particuliers peuvent commander Professional et Business, au mois ou à l'année. La page [Où Rediacc est disponible](/fr/availability) montre pour chaque pays ce que les entreprises et les particuliers peuvent commander, et pourquoi quelque chose n'est pas encore possible. Enterprise, les devis, les crédits d'IA, les Politiques de maintenance et les services payants sont réservés aux entreprises et aux autres organisations. La [page des tarifs](/fr/pricing) affiche le prix total pour chaque pays de l'UE sous **Particulier (TVA comprise)**. Les prix pour les entreprises sur cette page des tarifs sont hors TVA.

Des licences supplémentaires, ou un passage de Professional à Business, prennent effet immédiatement. Seule la différence pour les jours restants de la période payée est facturée, et la fin de la période ne change pas. Si cette facture reste impayée, seul le changement est annulé et le forfait payé se poursuit. Le passage de la facturation mensuelle à la facturation annuelle ouvre une nouvelle période, et les jours non utilisés du mois payé sont déduits de la nouvelle facture. Un nombre réduit de licences est possible à partir de la période suivante, par l'intermédiaire du support.

## Résilier et se rétracter

Un forfait payant peut être résilié à tout moment. Il court jusqu'à la fin de la période déjà payée, et aucune autre facture n'est émise. Il y a trois moyens :

1. Le propriétaire résilie sur la page d'abonnement du portail (**/account/subscription**). Jusqu'au dernier jour, la résiliation peut y être annulée.
2. La page [Résilier vos contrats ici](/fr/cancel-contract) fonctionne sans connexion. Chaque page du site web contient un lien vers elle, en bas.
3. Un e-mail à [contact@rediacc.com](mailto:contact@rediacc.com).

Le portail et la page confirment immédiatement la réception par e-mail, avec la date et l'heure. Après une déclaration sur la page, le propriétaire du compte reçoit aussi un e-mail avec un bouton qui l'exécute. Sans ce bouton, une personne s'en charge, et la déclaration compte à partir du moment où elle est arrivée.

Un particulier peut aussi se rétracter d'une commande dans un délai de 14 jours, sans motif, dans le portail ou sur la page [Se rétracter du contrat](/fr/withdraw-contract). L'argent versé est remboursé par virement bancaire dans les 14 jours. Les jours d'utilisation ne sont facturés que si le client a demandé, lors de la commande, de commencer avant la fin de ces 14 jours. Le compte retrouve ensuite le forfait qu'il avait avant la commande. Après une rétractation, le forfait suivant de la même personne commence dès réception de son paiement.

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

## Licences de test

L'onglet Licences de test des paramètres du compte (**/account/eval-licenses**) liste les licences de test émises à l'organisation, généralement par un partenaire de Rediacc qui mène une preuve de concept. Chaque ligne affiche l'édition, la date d'émission, l'expiration avec les jours restants et le statut. **Télécharger** enregistre le fichier de licence d'une licence de test active et est désactivé après l'expiration. L'expiration est un arrêt définitif. Les alertes par e-mail suivent la préférence d'expiration des licences de test dans [Notifications du portail et e-mails](/fr/docs/portal-notifications).

## Parrainer et gagner

Lorsque le programme est ouvert, les clients professionnels trouvent **/account/refer** dans le portail. La page contient un lien personnel et un court texte à partager. Elle indique la récompense, qui est une somme déduite d'une facture ou des dépôts supplémentaires, et la personne parrainée peut en recevoir une aussi. Ses règles précisent quand elle arrive et s'il existe une limite. Il n'y a pas de récompense pour ses propres comptes ou sa propre entreprise, ni pour une personne présentée par un partenaire Rediacc. Une personne peut d'abord vérifier un nouveau filleul.

La somme déduite d'une facture fonctionne de deux façons. Pour la personne parrainée, c'est une remise qui réduit le prix avant TVA. Pour le client qui a partagé le lien, c'est une récompense : la TVA est calculée sur le prix entier et la récompense est déduite du total. La facture l'indique sous le total. La récompense est un montant en dollars américains. Une facture en euros indique la même valeur en euros, au taux de la liste de prix en euros. Si la facture est moins élevée, le reste est perdu.

Un client qui a connu Rediacc par un partenaire peut saisir le code partenaire sur la page d'abonnement. Le délai qui y est indiqué court à partir de la première inscription de l'entreprise, et non de chaque compte. Ce n'est pas un code de réduction.

## Voir aussi

- [Machines et clusters](/fr/docs/subscription-licensing-slots)
- [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations)
- [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Installation sur site](/fr/docs/on-premise)
