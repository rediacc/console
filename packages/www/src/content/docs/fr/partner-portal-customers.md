---
title: Clients, affaires et offres des partenaires
description: "Comment les partenaires gèrent les clients et les licences de test, enregistrent des affaires et construisent des offres pour les clients."
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: fr
sourceHash: "8923f161751aa8d1"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Clients, affaires et offres des partenaires

Ces pages sous **/account/partner** couvrent le travail commercial d'un partenaire : clients, licences de test, affaires enregistrées et offres.

## Clients

La page **/account/partner/customers** liste les organisations gérées par le partenaire, avec recherche par entreprise ou contact. Une adresse saisie ne crée aucun compte et n'envoie aucun e-mail. Le client se rattache en acceptant un lien :

1. Choisir **Ajouter un client** et saisir l'entreprise, un nom de contact et éventuellement un e-mail de contact. L'e-mail n'est qu'une note.
2. Copier le lien affiché par le portail et l'envoyer au client. Il fonctionne une fois, jusqu'à la date indiquée.
3. Le client ouvre le lien, se connecte avec son propre compte et accepte. Seul le propriétaire de son organisation peut accepter.

Le client apparaît alors comme accepté et non plus en attente. Tant qu'il attend, **Créer un nouveau lien** invalide les anciens liens, et l'e-mail de contact peut être noté ou corrigé. Un client n'appartient qu'à un seul partenaire.

### Annuler une acceptation erronée

Si le mauvais compte a accepté, un administrateur partenaire ouvre la page du client et choisit **Mauvais compte ?**. Le client repasse en attente, les anciens liens ne fonctionnent plus et un nouveau peut être envoyé. Le portail refuse tant que le client a une licence de test active (la révoquer d'abord), une offre émise (l'archiver d'abord) ou une licence payante en cours (contacter le support). Le support traite aussi le cas d'un client rattaché avant l'existence des liens client.

## Licences de test

La page client **/account/partner/customers/:id** affiche les coordonnées et les licences de test. Les actions ci-dessous exigent un client ayant accepté.

- **Envoyer le lien de connexion** envoie au client un lien de connexion par e-mail.
- **Émettre une licence de test** s'adresse à un client qui envisage sérieusement Enterprise. La licence dure le nombre de jours choisi, dans la limite d'un maximum. Il y a une licence de test par client ; émise par erreur, elle peut être révoquée dans les 24 heures puis émise à nouveau. Le partenaire a un plafond de licences actives en même temps.
- Chaque licence peut être téléchargée, renvoyée ou révoquée. La révocation met fin à l'accès du client.

Les clients voient leur licence de test dans l'onglet Licences de test décrit dans [Abonnement et licences](/fr/docs/subscription-licensing).

## Affaires

Enregistrer une affaire protège la marge du partenaire sur une opportunité pendant 90 jours une fois l'affaire approuvée. Pendant ce délai, un seul enregistrement approuvé peut retenir un client, identifié par le domaine de l'entreprise. Un second enregistrement peut tout de même être soumis. Le portail indique alors qu'un enregistrement approuvé existe, et le second ne peut pas être approuvé tant que le premier reste valable.

1. Ouvrez **/account/partner/deals/new**.
2. Choisissez un client existant ou saisissez-en un nouveau (entreprise et domaine).
3. Saisissez la valeur et la devise, une date de clôture prévue suffisamment éloignée, et une description. Les renouvellements ne peuvent pas être enregistrés comme de nouvelles affaires.
4. Soumettez pour approbation.

La liste **/account/partner/deals** affiche le numéro, le client, la valeur, le statut et la fenêtre de protection, filtrables par statut. La page d'une affaire, **/account/partner/deals/:id**, affiche la description, la chronologie des statuts, la fenêtre de protection et les offres liées. Tant que l'affaire est approuvée et dans sa fenêtre, la remise des affaires enregistrées s'applique aux offres liées. **Marquer comme gagnée** et **Marquer comme perdue** ne fonctionnent que lorsque la fenêtre est ouverte.

## Offres

La page **/account/partner/offers** liste les propositions aux clients avec le numéro de devis, le statut et la dernière mise à jour. **Nouvelle offre** demande un nom et un client. Une ligne peut être ouverte, dupliquée, archivée une fois émise, ou supprimée tant qu'elle est un brouillon.

Le générateur **/account/partner/offers/:id** comporte les sections **Configuration**, **Capacité** et **Ajustements de fonctionnalités**, une pour chaque prestation (formation, support, migration, reprise et sécurité), **Services inclus** et **Remise**, et `/account/partner/offers/:id/:section` en ouvre une. Les modifications s'enregistrent automatiquement, et une affaire enregistrée est liée dans la section **Remise**. **Émettre le devis** fige un instantané, attribue un numéro de devis et met l'offre en lecture seule.

La proposition **/account/partner/offers/:id/proposal** est la vue destinée au client. **Télécharger le PDF** produit le document à envoyer.

## Services inclus

Une affaire importante apporte d'autres services sans frais : un pack de sécurité, davantage de places en formation de groupe publique et, pour les affaires les plus importantes, une assistance 24 h/24 et 7 j/7. La section **Services inclus** du générateur montre ceux que l'affaire comprend et ce qui manque pour le suivant. Les prestations de l'équipe Rediacc commencent à la date indiquée dans le contrat signé.

- Ils s'ajoutent d'eux-mêmes. La proposition cite chacun avec sa valeur catalogue et indique qui le fournit.
- Le seuil se mesure à la valeur catalogue de l'affaire pour toute la durée. La remise propre du partenaire n'y change rien.
- Rediacc les paie et les fournit. Le partenaire ne paie rien et ne gagne rien sur ces services.
- Un pack plus grand qui contient un pack inclus ne coûte que la différence. Le partenaire achète cette différence à son prix d'achat habituel.

Un partenaire qui possède un certificat valide peut fournir pour Rediacc un pack de sécurité ou des places de formation, contre une rémunération fixe :

1. Émettre le devis, ouvrir la section **Services inclus** et choisir **Demander à le fournir**. Les deux parties se mettent d'accord pour chaque commande. Rediacc peut aussi solliciter un partenaire. Cette demande apparaît sur la page **Offres**.
2. Une fois l'accord conclu, la proposition nomme le partenaire pour le compte de Rediacc. Le partenaire fournit le service dans les 90 jours suivant la commande.
3. Après la confirmation du client, le partenaire envoie sa facture et saisit son numéro sur la page **Offres**. Rediacc paie sous 30 jours.

## Voir aussi

- [Portail partenaire](/fr/docs/partner-portal)
- [Administration des partenaires](/fr/docs/admin-portal-partners)
