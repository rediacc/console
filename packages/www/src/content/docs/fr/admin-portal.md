---
title: Portail d'administration
description: À quoi sert chaque page du portail d'administration Rediacc, du tableau de bord et des abonnements aux partenaires, aux devis et à la banque de questions.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: fr
sourceHash: "bc5fd4d3fe00da96"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portail d'administration

Le portail d'administration est la partie du portail web réservée au root, sous **/account/admin**. Il s'adresse à l'opérateur d'un serveur de comptes : Rediacc lui-même pour le service hébergé, ou le root d'un déploiement on-premise, qui sert les mêmes pages. Les clients et les partenaires ne le voient jamais.

Chaque section ci-dessous correspond à une page, avec son rôle et ses actions principales. Les certificats de délégation, les certificats on-premise, les incidents de sécurité, l'administration du stockage de configuration et la politique de version ont leur propre documentation : voir [Chaîne de licences](/fr/docs/license-chain), [On-Premise](/fr/docs/on-premise), [Réponse aux incidents de sécurité](/fr/docs/security-incident-response), [Stockage de configuration](/fr/docs/config-storage) et [Canaux de publication](/fr/docs/release-channels).

## Tableau de bord d'administration

Le tableau de bord, à l'adresse **/account/admin**, donne d'un coup d'œil l'état de l'installation : nombre total de clients, d'abonnements et de machines, partenaires de conception, abonnements par offre et par statut, et activations de machines les plus récentes. C'est la première étape pour vérifier que le service est en bonne santé.

## Activité

La page d'activité, à l'adresse **/account/admin/activity**, est le journal d'événements de toute l'installation. Des filtres permettent de la restreindre par catégorie, type, ID de client et ID d'abonnement. Chaque ligne indique le client, l'abonnement, l'acteur et la source, et **Voir les détails** ouvre l'événement complet. Elle sert à savoir qui a fait quoi, et quand.

## Abonnements

La page des abonnements, à l'adresse **/account/admin/subscriptions**, liste chaque abonnement avec son client, son organisation, son offre, son statut, son nombre de machines et son expiration. On peut rechercher par e-mail ou par ID, et filtrer par offre et par statut. **Voir** ouvre un abonnement, **Créer** en démarre un manuel, et un abonnement peut être supprimé depuis la liste.

## Créer un abonnement

Le formulaire **/account/admin/subscriptions/new** émet un abonnement à la main, pour les contrats conclus en dehors du paiement en libre-service. Il demande l'e-mail ou l'ID du client, un type (abonnement, essai ou perpétuel), le nombre maximal d'activations et une expiration facultative.

## Détail de l'abonnement

La page **/account/admin/subscriptions/:id** présente un abonnement : informations sur l'offre, fonctionnalités et limites de ressources, compteurs mensuels d'émission de licences de dépôt et machines activées avec leur dernier signal. **Modifier** change les limites et **Supprimer** retire l'abonnement.

## Détail du client

La page **/account/admin/customers/:id** présente les informations d'inscription d'un client, son rôle et ses abonnements. Elle couvre aussi deux actions de support. **Déverrouiller le compte** lève un verrouillage de connexion, et le paramètre d'audit de la console rend l'historique d'audit d'un client visible à partir d'une date choisie, quelle que soit l'offre.

## Crédits IA

La page **/account/admin/ai-credits** contrôle le service Rediacc AI. L'interrupteur global suspend ou reprend l'IA pour toutes les organisations. Par organisation, la page affiche le solde, **Bloquer l'IA** et **Débloquer l'IA** contrôlent l'accès, et **Attribuer des crédits** ajoute un lot avec un montant, une référence de paiement et une expiration en mois. Un lot peut être remboursé.

## Factures

La page **/account/admin/invoices** archive les factures de tous les clients. Les totaux indiquent le nombre de factures, les factures payées et le chiffre d'affaires. On peut rechercher par numéro de facture, filtrer par statut (payée, ouverte, annulée ou irrécouvrable), et **Régénérer le PDF** reconstruit le document d'une facture.

## Aperçu des contacts

La page **/account/admin/contact** compte les envois du formulaire de contact : le total, les sept derniers jours et une répartition par sujet. C'est le récapitulatif placé au-dessus de la liste des envois.

## Envois du formulaire de contact

La page **/account/admin/contact/submissions** liste chaque message du formulaire de contact du site, avec le nom, le sujet, la source et la langue. Les filtres portent sur le statut (nouveau, lu, répondu, archivé) et sur le sujet, et un envoi peut recevoir un statut ou être supprimé.

## Aperçu des retours

La page **/account/admin/feedback** résume les rapports envoyés par la commande `rdc feedback` : le nombre d'empreintes distinctes et le total des occurrences, avec un lien vers les rapports.

## Rapports de retour

La page **/account/admin/feedback/reports** liste les rapports regroupés par empreinte, avec la commande, l'erreur, les occurrences, les auteurs, les organisations, les versions, ainsi que les première et dernière apparitions. Le statut d'un groupe se modifie ici, et un groupe corrigé consigne la version qui l'a corrigé.

## Newsletter

La page **/account/admin/newsletter** rend compte de la croissance de la newsletter : abonnés par source, taux de conversion et téléchargements de lead magnets.

## Abonnés à la newsletter

La page **/account/admin/newsletter/subscribers** liste les abonnés avec leur source, leur langue et leur statut (en attente, confirmé ou désabonné). On peut filtrer par statut ou par source, et supprimer un abonné.

## Lead magnets

La page **/account/admin/newsletter/lead-magnets** liste les téléchargements des ressources à accès conditionnel du site, avec le lead magnet et la date.

## Tokens API root

La page **/account/admin/root-tokens** crée des tokens de portée root qui permettent à un agent d'agir en tant que root depuis une IP liée, derrière une session TOTP. Un token a un nom et une expiration en jours. Le secret n'est affiché qu'une fois, à la création, et une limite sur les tokens actifs impose d'en révoquer un avant d'en créer un autre. Le tableau indique l'IP liée, la dernière utilisation et l'expiration, et **Révoquer** met fin à un token.

## Partenaires

La page **/account/admin/partners** est le registre des partenaires actifs, avec l'entreprise, le niveau et la date d'adhésion, filtrable par niveau et par statut. Ouvrir une ligne mène au détail du partenaire.

## Détail du partenaire

La page **/account/admin/partners/:id** permet de gérer un partenaire. **Mettre à jour le niveau** attribue un niveau, et le niveau effectif retombe à Registered lorsqu'un partenaire Silver ou supérieur n'a pas deux certificats valides. La page contient aussi la suspension et la réactivation, l'approbation de la fiche pour l'annuaire public, les dérogations aux limites de licences d'évaluation, la liste de conformité, les membres, les certificats (avec révocation) et les deals.

## Candidatures de partenaires

La page **/account/admin/partner-applications** est la file des candidatures pour rejoindre le programme. **Examiner** affiche les informations du candidat. **Approuver** crée l'organisation partenaire et envoie au candidat un lien de connexion par e-mail, et **Rejeter** exige un motif que le candidat voit.

## Deals des partenaires

La page **/account/admin/partner-deals** est la file des deals enregistrés. Un domaine enregistré par plusieurs partenaires est signalé comme conflit. **Approuver** démarre la fenêtre de protection de 90 jours, **Rejeter** exige un motif, et un devis émis affiche son état d'attribution avec **Attribuer manuellement** si nécessaire.

## Devis des partenaires

La page **/account/admin/partner-quotes** liste les devis émis pour tous les partenaires, avec le client, la valeur totale du contrat, la marge et la validité ; on peut filtrer par partenaire et selon que la licence a été attribuée ou non.

## Détail du devis partenaire

La page **/account/admin/partner-quotes/:id** présente le résumé de la proposition, l'économie du partenaire, le deal lié et le client. **Enregistrer le paiement et attribuer la licence** fait passer l'abonnement du client à l'édition du devis une fois le paiement reçu. L'attribution est irréversible, et une licence d'évaluation active est remplacée.

## Banque de questions

La page **/account/admin/question-bank** gère les questions d'examen de certification par parcours, sujet et difficulté. Les questions se créent et se modifient avec leurs options, la bonne réponse et l'explication. **Désactiver** retire une question des nouveaux examens sans la supprimer, de sorte que les tentatives précédentes restent cohérentes.

## Certificats des partenaires

La page **/account/admin/certificates** liste les certifications détenues par tous les partenaires, filtrable par partenaire. **Révoquer** retire immédiatement un certificat à son titulaire.

## Versions du catalogue

La page **/account/admin/catalog-versions** liste les catalogues du générateur d'offres publiés. **Voir** affiche le contenu d'une version, et un nouveau catalogue se publie en collant son JSON, qui est validé avant l'enregistrement.

## Suivi des évaluations

La page **/account/admin/evals** supervise les licences d'évaluation émises par les partenaires, avec le partenaire, le client, l'offre et les dates de délivrance et d'expiration. Les filtres portent sur le statut et sur les licences qui expirent sous sept jours. **Révoquer** met fin à une évaluation, suspend l'abonnement d'essai du client et libère l'un des emplacements d'évaluation du partenaire.

## Demandes de changement de nom

La page **/account/admin/name-changes** examine les changements de nom d'affichage demandés par les membres. **Approuver** met le nom à jour immédiatement, et **Rejeter** exige une note expliquant pourquoi.
