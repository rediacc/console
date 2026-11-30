---
title: Portail partenaire
description: À quoi sert chaque page du portail partenaire Rediacc, du tableau de bord et du programme d'étude aux clients, aux deals et aux offres.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: fr
sourceHash: "80b3664c74935763"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portail partenaire

Le portail partenaire est la partie du portail web réservée aux membres du programme partenaire Rediacc, sous **/account/partner**. Il couvre quatre tâches : rejoindre le programme, se faire certifier, gérer les clients et leurs licences d'évaluation, et enregistrer des deals et préparer des offres. Une personne qui appartient à la fois au programme et à un compte classique en choisit un à la connexion et peut basculer depuis la barre latérale. Un compte extérieur au programme voit un avis indiquant qu'un accès partenaire est nécessaire.

Chaque section ci-dessous correspond à une page, avec son rôle et ses actions principales.

## Accepter l'invitation partenaire

La page **/account/partner/invite/accept** finalise l'invitation à rejoindre une organisation partenaire. Le lien de l'e-mail d'invitation contient un token ; l'ouvrir fait entrer dans le programme et mène au portail. Un lien sans son token, expiré ou déjà utilisé affiche une explication, et un administrateur partenaire peut envoyer une nouvelle invitation.

## Tableau de bord partenaire

Le tableau de bord, à l'adresse **/account/partner**, résume la situation du partenaire : progression vers le niveau suivant avec ses exigences, un avertissement lorsque des certificats expirent sous 30 jours, les deals récents, les réussites obtenues et la série d'entraînements en cours. C'est le point de départ pour décider de la suite, par exemple renouveler un certificat pour conserver un niveau.

## Équipe partenaire

La page d'équipe, à l'adresse **/account/partner/team**, liste les membres de l'organisation partenaire et ses invitations en attente. Les administrateurs partenaires peuvent utiliser **Inviter un membre** (par e-mail professionnel), **Retirer** un membre et **Annuler** une invitation. Les autres membres ne voient que la liste.

## Profil public

La page de profil, à l'adresse **/account/partner/profile**, contrôle la fiche de l'entreprise dans l'annuaire public « Trouver un partenaire ». L'inscription est facultative. Les champs sont le nom affiché, la description, l'URL du logo, les pays desservis, les langues et les services, et **Enregistrer la fiche** les sauvegarde. Un administrateur approuve chaque fiche, et la modification d'un champ public la renvoie en approbation. Seul un administrateur partenaire peut modifier.

## Programme d'étude

La page d'étude, à l'adresse **/account/partner/study**, liste les parcours commercial, technique et clustering, chacun étant une suite de modules. C'est le chemin vers la certification : on termine d'abord les modules d'un parcours, puis **Passer l'examen** devient l'étape suivante. Chaque module affiche sa progression, et un parcours sans module publié l'indique.

## Module d'étude

La page d'un module, à l'adresse **/account/partner/study/:track/:moduleId**, contient le contenu de la leçon et ses activités interactives. **Marquer comme terminé** se débloque une fois toutes les activités essayées, et Précédent et Suivant font avancer dans le parcours.

## Entraînement quotidien

L'entraînement, à l'adresse **/account/partner/drill**, se compose de cinq questions rapides par jour pour entretenir la connaissance du produit. Il n'y a pas de chronomètre et une mauvaise réponse ne coûte rien. Chaque réponse s'accompagne d'une explication, et le récapitulatif indique le score ainsi que la série en cours et la plus longue. Une fois l'entraînement du jour terminé, la page invite à revenir demain.

## Examen de certification

La page d'examen, à l'adresse **/account/partner/exam/:track**, lance l'examen d'un parcours : 20 questions en 30 minutes, avec 17 bonnes réponses requises pour réussir. **Démarrer l'examen** lance le chronomètre et **Soumettre l'examen** le note. La vue des résultats affiche le score et recommande des modules à revoir après un échec. Une réussite délivre un certificat.

## Certificats

La page des certificats, à l'adresse **/account/partner/certificates**, liste les certificats obtenus avec leur numéro, leur titulaire, le parcours, les dates de délivrance et d'expiration et le statut. **Télécharger le PDF** enregistre le certificat et **Copier le lien de vérification** fournit un lien que n'importe qui peut ouvrir sur la page de vérification. Les dates de renouvellement alimentent les avertissements de niveau du tableau de bord.

## Vérifier un certificat

La page publique **/account/verify** contrôle un numéro de certificat, et un lien de la forme **/account/verify/:certificateNumber** ouvre directement le résultat. Elle ne demande aucune connexion et affiche le titulaire, le parcours, le programme, le statut, la date de délivrance et la date d'expiration, ou indique que le numéro est introuvable. Elle s'adresse au client qui veut une preuve qu'un partenaire est certifié.

## Aide à la vente

L'index de l'aide à la vente, à l'adresse **/account/partner/enablement**, réunit des arguments et des guides pour présenter et vendre Rediacc : ce qu'est Rediacc, un argumentaire éclair, les capacités clés, un guide du premier rendez-vous, le traitement des objections, le positionnement face à la concurrence, un sélecteur de solution, produit contre services et une explication des tarifs.

## Page d'aide à la vente

Un guide à l'adresse **/account/partner/enablement/:slug** présente l'un de ces sujets en entier, avec un lien de retour vers l'index. Un slug inconnu affiche un avis de page introuvable.

## Clients

La page des clients, à l'adresse **/account/partner/customers**, liste les organisations gérées par le partenaire, avec une recherche par entreprise ou par contact. **Ajouter un client** demande l'entreprise, le nom d'un contact et, facultativement, son e-mail. L'ajout d'un client n'envoie aucun e-mail : le contact reçoit un lien de connexion lors de l'émission de la première offre. Un client n'appartient qu'à un seul partenaire, et un e-mail de contact manquant peut être ajouté une fois depuis la liste.

## Détail du client

La page **/account/partner/customers/:id** présente les coordonnées d'un client et ses licences d'évaluation. **Envoyer un lien de connexion** envoie au client un lien de connexion par e-mail. **Émettre une licence d'évaluation** crée une licence d'évaluation pour un nombre de jours choisi, dans la limite d'un maximum, avec une seule licence active par client et une limite sur les licences simultanées. Chaque licence peut être téléchargée, renvoyée par e-mail au client ou révoquée, ce qui met fin à l'accès du client. Le client les voit dans l'onglet Essais décrit dans [Abonnement et licences](/fr/docs/subscription-licensing).

## Deals

La page des deals, à l'adresse **/account/partner/deals**, liste les deals enregistrés avec leur numéro, le client, la valeur, le statut et la fenêtre de protection ; on peut filtrer par statut et rechercher par client ou par numéro. L'enregistrement d'un deal protège la marge du partenaire sur une opportunité pendant 90 jours dès que le deal est approuvé.

## Enregistrer un deal

Le formulaire **/account/partner/deals/new** soumet une opportunité pour approbation. Il demande un client existant ou nouveau (entreprise et domaine), la valeur et la devise, une date de clôture prévue située à un nombre minimal de jours, et une description. Les renouvellements ne peuvent pas être enregistrés comme de nouveaux deals.

## Détail du deal

La page **/account/partner/deals/:id** présente la description d'un deal, sa chronologie de statut, sa fenêtre de protection et les offres liées. Tant que le deal est approuvé et dans sa fenêtre de protection, la remise de deal enregistré s'applique aux offres qui lui sont liées. **Marquer comme gagné** et **Marquer comme perdu** consignent l'issue, et seulement tant que la fenêtre de protection est ouverte.

## Offres

La page des offres, à l'adresse **/account/partner/offers**, liste les propositions aux clients avec leur numéro de devis, leur statut et leur dernière mise à jour. **Nouvelle offre** demande un nom d'offre et un client. Chaque ligne peut être ouverte, dupliquée, archivée une fois émise ou supprimée tant qu'elle est un brouillon.

## Générateur d'offres

Le générateur, à l'adresse **/account/partner/offers/:id**, configure une offre section par section : configuration, capacité, fonctionnalités, formation, support, migration, reprise, sécurité, déblocages et remise. L'adresse `/account/partner/offers/:id/:section` ouvre une section précise. Les modifications s'enregistrent automatiquement, et un deal enregistré peut être lié dans la section de la remise. **Émettre le devis** fige un instantané, attribue un numéro de devis et rend l'offre en lecture seule.

## Proposition d'offre

La proposition, à l'adresse **/account/partner/offers/:id/proposal**, est la présentation d'une offre destinée au client. **Télécharger le PDF** produit le document à envoyer, et **Retour au générateur** ramène au générateur.
