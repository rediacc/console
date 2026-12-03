---
title: Portail partenaire
description: Rejoindre le programme partenaire de Rediacc, gérer l'équipe et le profil du partenaire, et obtenir une certification.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: fr
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portail partenaire

Le portail partenaire est la partie du portail web destinée aux membres du programme partenaire de Rediacc, sous **/account/partner**. Il couvre l'adhésion au programme, la certification, la gestion des clients et des licences d'évaluation, ainsi que l'enregistrement d'affaires et la construction d'offres. Une personne qui appartient à la fois au programme et à un compte ordinaire en choisit un à la connexion et peut basculer depuis la barre latérale. Un compte extérieur au programme voit un avis indiquant qu'un accès partenaire est nécessaire. Les clients, les affaires et les offres sont décrits dans [Clients, affaires et offres des partenaires](/fr/docs/partner-portal-customers).

## Rejoindre le programme

1. Ouvrez le lien de l'e-mail d'invitation. Il mène à **/account/partner/invite/accept**.
2. Le lien fait rejoindre l'organisation partenaire et continue vers le portail.

Un lien sans son token, expiré ou déjà utilisé affiche une explication. Un administrateur partenaire peut envoyer une nouvelle invitation.

## Tableau de bord, équipe et profil

| Page | Chemin | Usage |
|---|---|---|
| Tableau de bord | `/account/partner` | Progression du niveau avec les exigences du niveau suivant, un avertissement lorsque des certificats expirent sous 30 jours, les affaires récentes, les réussites et la série d'entraînement |
| Équipe | `/account/partner/team` | Membres et invitations en attente. Les administrateurs partenaires peuvent **Inviter un membre** par e-mail professionnel, **Retirer** un membre et **Annuler** une invitation. Les autres membres ne voient que la liste |
| Profil public | `/account/partner/profile` | La fiche dans l'annuaire public Trouver un partenaire. L'inscription est facultative. Les champs sont le nom d'affichage, la description, l'URL du logo, les pays, les langues et les services. **Enregistrer la fiche** les stocke |

Un administrateur approuve chaque fiche, et modifier un champ public la renvoie en approbation. Seul un administrateur partenaire peut modifier.

## Se faire certifier

1. Ouvrez **/account/partner/study**. Trois parcours (vente, technique et clustering) sont des suites de modules.
2. Ouvrez un module. Sa leçon contient des activités interactives, et **Marquer comme terminé** se déverrouille une fois chaque activité essayée.
3. Lorsque les modules d'un parcours sont terminés, **Passer l'examen** devient l'étape suivante.
4. Ouvrez **/account/partner/exam/:track** et sélectionnez **Démarrer l'examen**. L'examen comporte 20 questions en 30 minutes. **Soumettre l'examen** le note.
5. Un score de 10 ou plus est réussi et délivre un certificat standard. Un score de 17 ou plus délivre le certificat Pro. Après un échec, la vue des résultats recommande des modules à revoir.

L'entraînement quotidien, **/account/partner/drill**, est de cinq questions par jour sans minuteur. Une mauvaise réponse ne coûte rien, chaque réponse affiche une explication et le récapitulatif montre la série actuelle et la plus longue.

## Certificats

La page **/account/partner/certificates** liste les certificats avec le numéro, le titulaire, le parcours, les dates et le statut. **Télécharger le PDF** en enregistre un, et **Copier le lien de vérification** donne un lien que tout le monde peut ouvrir. Les dates de renouvellement déclenchent les avertissements du tableau de bord.

La page publique **/account/verify** vérifie un numéro de certificat, et **/account/verify/:certificateNumber** ouvre directement le résultat. Aucune connexion n'est nécessaire. Elle affiche le titulaire, le parcours, le programme, le statut et les dates, ou indique que le numéro est introuvable.

## Aide à la vente

L'index **/account/partner/enablement** rassemble des arguments et des guides : ce qu'est Rediacc, un argumentaire éclair, les capacités principales, un guide de premier rendez-vous, la gestion des objections, le positionnement concurrentiel, un sélecteur de solutions, produit contre services et une explication des tarifs. Chaque sujet s'ouvre à **/account/partner/enablement/:slug**.

## Voir aussi

- [Clients, affaires et offres des partenaires](/fr/docs/partner-portal-customers)
- [Administration des partenaires](/fr/docs/admin-portal-partners)
- [Abonnement et licences](/fr/docs/subscription-licensing)
