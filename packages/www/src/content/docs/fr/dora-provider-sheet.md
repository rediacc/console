---
title: "Fiche d'information fournisseur DORA"
description: "Informations sur le fournisseur à reporter dans le registre d'informations DORA d'une entité financière : identité juridique, services, localisation des données, sous-traitants, délais de préavis et droit applicable."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: fr
sourceHash: "367e2d8e5ac3e08f"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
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
| LEI | Aucun détenu |

## Services et localisation des données

### Services et types de registre

| Service | Description | Type de service du registre |
|---|---|---|
| Service de compte hébergé | Le portail de compte et l'API sur `<region>.rediacc.cloud` : connexion, organisations, abonnements, émission de licences, stockage chiffré des configurations, stockage de sauvegarde hébergé, dossiers d'incident, le service de commandes hébergé et l'Assistant IA. | S19, service hébergé |
| Logiciel sur site | La CLI `rdc` et l'agent Rediacc sur le serveur, exploités par l'entité financière sur ses propres machines. Les données des dépôts restent sur ces machines. | S13 (licence logicielle) avec S03 (gestion de projet et support TIC) lorsque le support est acheté |

Les lignes applicables dépendent de ce que l'entité financière utilise. Les types de registre sont une correspondance suggérée. L'entité fait le choix final selon les règles de son propre registre.

### Option sur site

Les dépôts, leurs daemons Docker et leurs données tournent sur des machines que l'entité financière exploite, et `rdc` y accède par SSH. Rediacc ne traite les données des dépôts en service que lorsque l'entité utilise [le service de commandes hébergé](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ou l'Assistant IA. Les sauvegardes hébergées, lorsqu'elles sont utilisées, sont stockées par Rediacc chiffrées avec des clés détenues par le client. Le recours au service de compte hébergé reste facultatif pour les fonctions de licence, de configuration et de sauvegarde. Voir [Architecture](/fr/docs/architecture) et [Souveraineté des données](/fr/docs/legal-data-sovereignty).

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
| Cloudflare, Inc. | États-Unis ; réseau mondial | 1 | Hébergement du portail de compte et de l'API (Workers), de la base de données des comptes (D1), du stockage de sauvegarde hébergé par Rediacc et du stockage d'objets (R2), diffusion de contenu, DNS, protection des formulaires contre les robots (Turnstile), conteneurs du service de commandes hébergé et de l'Assistant IA, et stockage des rapports d'activité (Analytics Engine). Uniquement si le client a accepté le texte sur Rediacc AI : transmission de la conversation à Anthropic (AI Gateway), et journal de ces requêtes, sans les questions ni les réponses |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | La région AWS qui dessert la région du compte | 1 | Envoi des e-mails transactionnels : liens de connexion, avis et factures |
| Hostinger | Union européenne (serveurs virtuels) | 1 | Point d'accès de télémétrie et d'observabilité qui reçoit les données de télémétrie et les journaux du service |
| Anthropic Ireland, Limited | Irlande ; traitement aux États-Unis, en Europe, en Asie et en Australie, stockage aux États-Unis ; pour les contrôles de sécurité, l'assistance et les incidents de sécurité, également dans d'autres pays où Anthropic ou son groupe travaille | 1 | Uniquement si le client a accepté le texte sur Rediacc AI : réponse à la conversation avec un modèle d'IA |

Un fournisseur de modèle qu'un client connecte à l'Assistant IA ou à son propre agent d'IA n'est pas un sous-traitant, car le client le choisit et est partie au contrat avec lui. Les fournisseurs de Rediacc AI sont des sous-traitants, car Rediacc les choisit et est partie au contrat avec eux.

### Délais de préavis

| Événement | Délai |
|---|---|
| Ajout ou remplacement d'un sous-traitant | Au moins 30 jours avant le changement, par mise à jour de l'Accord de traitement des données et notification à l'adresse e-mail du compte. Une objection raisonnable formulée dans ce délai peut mener à la résiliation des services concernés avec remboursement des frais prépayés. Pour Rediacc AI, un propriétaire ou un administrateur autorise les deux sociétés nommées dans son texte en l'acceptant, et elles peuvent travailler à partir de ce moment. |
| Modification substantielle des Conditions d'utilisation | Au moins 30 jours avant son entrée en vigueur |
| Changement de prix | Au moins 30 jours (mensuel) ou 60 jours (annuel) avant la période de facturation à laquelle il s'applique |
| Correction d'un manquement grave avant résiliation | 30 jours après une notification sous forme textuelle |
| Export des données du compte après résiliation | Sous 30 jours, puis suppression des systèmes actifs |
| Incident de sécurité chez Rediacc | Alerte précoce sous 24 heures et notification sous 72 heures à compter de la prise de connaissance par Rediacc. Rapport final dans un délai d'un mois après la notification, ou sous 14 jours après qu'une mesure corrective ou d'atténuation est disponible pour une vulnérabilité activement exploitée. Voir [Réponse aux incidents de sécurité](/fr/docs/security-incident-response). |

Rediacc fait de son mieux pour envoyer un premier avis dans les 4 heures suivant sa prise de connaissance aux organisations ayant un avenant DORA signé. Cela reste fait au mieux, sans garantie, tant qu'un suppléant désigné et une seconde voie d'alerte n'existent pas. L'alerte précoce sous 24 heures s'applique à toutes les organisations.

## Droit applicable

Les Conditions d'utilisation sont régies par le droit de la République d'Estonie. Sous réserve des dispositions des Conditions relatives aux litiges, le tribunal de comté de Harju (Harju Maakohus) à Tallinn est seul compétent. La section sur l'arbitrage ne s'applique qu'aux clients dont l'établissement principal se trouve aux États-Unis.

## Notifications d'incident et contact

### Contact en cas d'incident

| Objet | Contact |
|---|---|
| Incidents de sécurité et signalements de vulnérabilités | [security@rediacc.com](mailto:security@rediacc.com) |
| Questions sur le contrat, la protection des données et les sous-traitants | [contact@rediacc.com](mailto:contact@rediacc.com) |

Les avis d'incident de Rediacc parviennent aux propriétaires et aux admins d'une organisation concernée dans le portail et par e-mail, et à son contact sécurité par e-mail. Avec un avenant DORA signé, l'adresse de contact DORA de l'organisation, si elle est renseignée, reçoit aussi l'e-mail. Chaque avis désigne Rediacc par sa raison sociale et son numéro d'immatriculation, pour le rapport propre à l'entité financière.

### Ce qui reste du ressort de l'entité financière

- Le registre d'informations et son évaluation de criticité.
- La classification des incidents et le choix de ce qu'il faut déclarer à l'autorité compétente.
- Les clauses contractuelles allant au-delà de cette fiche, le programme de tests et les informations destinées à l'organe de direction.
