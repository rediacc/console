---
title: "Fiche d'information fournisseur DORA"
description: "Informations sur le fournisseur à reporter dans le registre d'informations DORA d'une entité financière : identité juridique, services, localisation des données, sous-traitants, délais de préavis et droit applicable."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: fr
sourceHash: "b9b586bdb0b8506b"
sourceCommit: "54a95e4e9723196587d88381ced36b0292ce7682"
---

Cette fiche reprend ce qu'une entité financière soumise au [règlement (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) reporte en général dans son registre d'informations sur un prestataire tiers de services TIC (règlement d'exécution (UE) 2024/2956, modèles B_02.02, B_05.01 et B_05.02). Elle décrit ce que Rediacc fournit aujourd'hui. Les éléments prévus mais pas encore livrés sont signalés comme planifiés. La classification du service, l'évaluation de criticité et le registre lui-même restent du ressort de l'entité financière. Pour la correspondance avec la réglementation, voir [NIS2 et DORA](/fr/docs/legal-nis2-dora).

## Identité du fournisseur

| Champ | Valeur |
|---|---|
| Dénomination légale | {{legalName}} |
| Pays d'immatriculation | Estonie |
| Registre | {{registerName}} |
| Code d'immatriculation | {{registryCode}} |
| EUID | À confirmer avec l'extrait du registre estonien des entreprises ; fourni sur demande |
| Numéro de TVA | {{vatNumber}} |
| Adresse du siège | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonie |
| LEI | Aucun détenu ; disponible sur demande |

## Services et localisation des données

### Services et types de registre

| Service | Description | Type de service du registre |
|---|---|---|
| Service de compte hébergé | Le portail de compte et l'API sur `<region>.rediacc.cloud` : connexion, organisations, abonnements, émission de licences, stockage chiffré des configurations, stockage de sauvegarde hébergé et dossiers d'incident. | S19, service hébergé |
| Logiciel sur site | La CLI `rdc` et l'agent Rediacc sur le serveur, exploités par l'entité financière sur ses propres machines. Les données des dépôts restent sur ces machines. | S13 (licence logicielle) avec S03 (gestion de projet et support TIC) lorsque le support est acheté |

Les lignes applicables dépendent de ce que l'entité financière utilise. Les types de registre sont une correspondance suggérée. L'entité fait le choix final selon les règles de son propre registre.

### Option sur site

Les dépôts, leurs daemons Docker et leurs données tournent sur des machines que l'entité financière exploite, et `rdc` y accède par SSH. Rediacc ne traite pas les données des dépôts en service. Les sauvegardes hébergées, lorsqu'elles sont utilisées, sont stockées par Rediacc chiffrées avec des clés détenues par le client. Le recours au service de compte hébergé reste facultatif pour les fonctions de licence, de configuration et de sauvegarde. Voir [Architecture](/fr/docs/architecture) et [Souveraineté des données](/fr/docs/legal-data-sovereignty).

### Localisation des données

Un compte vit dans une seule région et y reste. La région se choisit à l'inscription et ne peut plus être modifiée ensuite.

| Région | Domaine | Localisation | Garantie de placement |
|---|---|---|---|
| Europe | `eu.rediacc.cloud` | Union européenne | Stockage de la configuration, des sauvegardes hébergées et des fichiers d'audit sous juridiction de l'UE, garanti par Cloudflare. Le placement de la base de données est une indication de localisation. |
| États-Unis | `us.rediacc.cloud` | Est de l'Amérique du Nord | Indications de localisation, au mieux |
| Asie-Pacifique | `asia.rediacc.cloud` | Asie-Pacifique | Indications de localisation, au mieux |

Les localisations sont des régions Cloudflare, pas des centres de données nommés. Les e-mails transactionnels de la région Asie-Pacifique partent du point d'accès de l'UE. Le détail figure dans [Régions de données](/fr/docs/data-regions).

## Sous-traitants et délais de préavis

### Sous-traitants

La liste correspond à la section 7 de l'[Accord de traitement des données](/fr/data-processing-agreement). Toutes les entrées sont des sous-traitants directs de Rediacc (rang 1 de la chaîne). L'Accord de traitement des données ne nomme aucun rang plus profond.

| Sous-traitant | Pays | Rang | Fonction |
|---|---|---|---|
| Cloudflare, Inc. | États-Unis ; réseau mondial | 1 | Hébergement du portail de compte et de l'API (Workers), de la base de données des comptes (D1), du stockage de sauvegarde et d'objets hébergé (R2), diffusion de contenu, DNS et protection des formulaires contre les robots (Turnstile) |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | La région AWS qui dessert la région du compte | 1 | Envoi des e-mails transactionnels : liens de connexion, avis et factures |
| Hostinger | Union européenne (serveurs virtuels) | 1 | Point d'accès de télémétrie et d'observabilité qui reçoit les données de télémétrie et les journaux du service |

Un fournisseur de modèle qu'un client connecte à un agent d'IA n'est pas un sous-traitant, car Rediacc ne le choisit pas et ne lui donne aucune instruction.

### Délais de préavis

| Événement | Délai |
|---|---|
| Ajout ou remplacement d'un sous-traitant | Au moins 30 jours avant le changement, par mise à jour de l'Accord de traitement des données et notification à l'adresse e-mail du compte. Une objection raisonnable formulée dans ce délai peut mener à la résiliation des services concernés avec remboursement des frais prépayés. |
| Modification substantielle des Conditions d'utilisation | Au moins 30 jours avant son entrée en vigueur |
| Changement de prix | 30 jours, effectif au début de la période de facturation suivante |
| Remède à une violation substantielle avant résiliation | 30 jours après notification écrite |
| Export des données du compte après résiliation | Sous 30 jours, puis suppression des systèmes actifs |
| Incident de sécurité chez Rediacc | Alerte précoce sous 24 heures, notification sous 72 heures et rapport final dans un délai d'un mois après la notification, à compter de la prise de connaissance par Rediacc. Voir [Réponse aux incidents de sécurité](/fr/docs/security-incident-response). |

Une première notification, au mieux, dans les 4 heures suivant la prise de connaissance par Rediacc, pour les organisations disposant d'un profil DORA, est planifiée mais pas encore livrée. Elle reste un engagement de moyens et non une garantie tant qu'un suppléant désigné et une seconde voie d'alerte n'existent pas. D'ici là, l'alerte précoce sous 24 heures s'applique à toutes les organisations.

## Droit applicable

Les Conditions d'utilisation sont régies par le droit de la République d'Estonie. Sous réserve des dispositions des Conditions relatives aux litiges, le tribunal de comté de Harju (Harju Maakohus) à Tallinn est seul compétent. La section sur l'arbitrage ne s'applique qu'aux clients dont l'établissement principal se trouve aux États-Unis.

## Notifications d'incident et contact

### Contact en cas d'incident

| Objet | Contact |
|---|---|
| Incidents de sécurité et signalements de vulnérabilités | [security@rediacc.com](mailto:security@rediacc.com) |
| Questions sur le contrat, la protection des données et les sous-traitants | [contact@rediacc.com](mailto:contact@rediacc.com) |

Les notifications d'incident de Rediacc parviennent aux propriétaires, aux administrateurs et au contact de sécurité d'une organisation concernée, dans le portail et par e-mail. Une adresse de contact DORA distincte par organisation est planifiée mais pas encore livrée.

### Planifié et pas encore livré

- Une première notification, au mieux, sous 4 heures après la prise de connaissance pour les organisations disposant d'un profil DORA.
- Une adresse de contact DORA par organisation comme destinataire des notifications d'incident.
- Des brouillons de rapports d'incident DORA dans les modèles de la Commission, pour la propre déclaration de l'entité financière.
- Le bloc d'identification de Rediacc (dénomination légale, code d'immatriculation, EUID, LEI s'il est détenu) imprimé sur chaque notification d'incident.

### Ce qui reste du ressort de l'entité financière

- Le registre d'informations et son évaluation de criticité.
- La classification des incidents et le choix de ce qu'il faut déclarer à l'autorité compétente.
- Les clauses contractuelles allant au-delà de cette fiche, le programme de tests et les informations destinées à l'organe de direction.
