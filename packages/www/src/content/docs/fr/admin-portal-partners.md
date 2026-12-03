---
title: Administration des partenaires
description: Comment les administrateurs root gèrent les partenaires, les candidatures, les affaires, les devis, les certificats, les examens et les licences d'évaluation.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: fr
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administration des partenaires

Ces pages réservées à root, sous **/account/admin**, font fonctionner le programme partenaires. Le côté partenaire est décrit dans [Portail partenaire](/fr/docs/partner-portal).

## Partenaires et candidatures

| Page | Chemin | Usage |
|---|---|---|
| Partenaires | `/account/admin/partners` | Liste des partenaires actifs avec entreprise, niveau et date d'adhésion. Filtrez par niveau et par statut |
| Détail du partenaire | `/account/admin/partners/:id` | **Modifier le niveau**, suspendre et réactiver, approuver l'inscription à l'annuaire public, remplacer les limites d'évaluation, liste de conformité, membres, certificats et affaires |
| Candidatures | `/account/admin/partner-applications` | File des demandes d'adhésion. **Examiner** affiche les détails. **Approuver** crée l'organisation partenaire et envoie un lien de connexion par e-mail. **Rejeter** exige un motif que le candidat voit |

Le niveau effectif retombe à Registered lorsqu'un partenaire Silver ou supérieur n'a pas deux certificats valides.

## Affaires et devis

| Page | Chemin | Usage |
|---|---|---|
| Affaires | `/account/admin/partner-deals` | File des affaires enregistrées. Un domaine enregistré par plus d'un partenaire est signalé comme conflit. **Approuver** démarre la fenêtre de protection de 90 jours. **Rejeter** exige un motif. Un devis émis affiche son état d'octroi avec **Accorder manuellement** si nécessaire |
| Devis | `/account/admin/partner-quotes` | Devis émis par l'ensemble des partenaires avec client, valeur totale du contrat, marge et validité. Filtrez par partenaire et selon que la licence a été accordée ou non |
| Détail du devis | `/account/admin/partner-quotes/:id` | Résumé de la proposition, économie du partenaire, affaire liée et client |

Sur la page de détail du devis, **Enregistrer le paiement et accorder la licence** fait passer l'abonnement du client à l'édition du devis une fois le paiement reçu. L'octroi est irréversible, et une licence d'évaluation active est remplacée.

## Certification

| Page | Chemin | Usage |
|---|---|---|
| Banque de questions | `/account/admin/question-bank` | Créez et modifiez les questions d'examen par parcours, sujet et difficulté, avec options, bonne réponse et explication. **Désactiver** retire une question des nouveaux examens et laisse les tentatives antérieures consultables |
| Certificats | `/account/admin/certificates` | Certifications de l'ensemble des partenaires, filtrables par partenaire. **Révoquer** retire un certificat immédiatement |
| Versions du catalogue | `/account/admin/catalog-versions` | Catalogues publiés du générateur d'offres. **Voir** affiche une version. Publiez-en une nouvelle en collant son JSON, qui est validé avant l'enregistrement |

## Suivi des évaluations

La page **/account/admin/evals** liste les licences d'évaluation émises par les partenaires, avec partenaire, client, offre, dates d'émission et d'expiration. Filtrez par statut et par licences expirant dans les sept jours. **Révoquer** met fin à une évaluation, suspend l'abonnement d'essai du client et libère l'un des emplacements d'évaluation du partenaire.

## Voir aussi

- [Portail d'administration](/fr/docs/admin-portal)
- [Portail partenaire](/fr/docs/partner-portal)
