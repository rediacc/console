---
title: "Conformité ISO 27001"
description: "Comment Rediacc correspond aux mesures de l'annexe A de l'ISO 27001 pour la gestion des actifs, la cryptographie, la sauvegarde, la journalisation et la sécurité réseau."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: fr
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

L'ISO/IEC 27001:2022 est la norme internationale des systèmes de management de la sécurité de l'information (SMSI). Référence : [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc est un composant des mesures techniques d'un SMSI. Il ne couvre pas toutes les mesures et ne certifie pas une organisation. Le tableau met en correspondance les mesures qu'il prend en charge.

## Correspondance avec l'annexe A

L'édition 2022 regroupe l'annexe A en mesures organisationnelles, humaines, physiques et technologiques. Les libellés ci-dessous nomment le sujet de la mesure.

| Sujet de la mesure | Capacité de Rediacc |
|---------------|--------------------|
| Inventaire des actifs | Chaque dépôt a un GUID unique. `rdc machine status <machine> --repositories` liste les dépôts d'une machine. |
| Cryptographie | Chaque dépôt est chiffré au repos avec sa propre clé. Les opérations distantes s'exécutent par SSH. Le stockage de configuration est chiffré côté client. |
| Contrôle d'accès | Clés SSH, tokens d'API avec liaison à l'IP et portée par équipe, authentification à deux facteurs facultative. |
| Sauvegarde | `rdc repo push` et `rdc repo pull` vers des destinations chiffrées. `rdc repo admin validate` vérifie l'intégrité. Voir [Destinations de sauvegarde](/fr/docs/backup-destinations). |
| Journalisation et surveillance | Le journal d'audit enregistre l'authentification, les tokens d'API, le stockage de configuration, les licences et les opérations sur les machines. `rdc machine status` affiche la santé de la machine. |
| Sécurité réseau | Un daemon Docker et un réseau par dépôt : les dépôts ne communiquent donc pas. |
| Développement sécurisé | Les forks fournissent des environnements de test à parité avec la production. Un fork contient toujours des données de production tant qu'il n'est pas assaini. |

## Gestion des actifs

Chaque dépôt est un actif distinct :

- Il a un GUID attribué à la création.
- `rdc machine status <machine> --repositories` affiche les dépôts par machine.
- Les relations de fork enregistrent l'origine d'un environnement cloné.

## Gestion des changements

Le workflow de fork s'adapte à un processus de changement :

1. **Fork.** `rdc repo fork` copie le dépôt de production.
2. **Test.** Appliquez et validez le changement sur le fork.
3. **Promotion.** `rdc repo promote` fait passer le fork en production.
4. **Audit.** Le journal d'audit enregistre chaque opération avec un horodatage et l'identité de l'auteur.

Le journal d'audit montre ce qui a été fait, pas si le changement a été approuvé. L'approbation reste dans le processus propre à l'organisation.

## Surveillance

- L'export du journal d'audit permet des revues de sécurité périodiques.
- `rdc machine status <machine> --system` affiche la santé de la machine.
- `rdc repo admin validate` vérifie l'intégrité d'un dépôt après un arrêt inattendu ou une sauvegarde.

## Paramètres de sécurité de l'organisation

Les propriétaires et les admins règlent ces contrôles pour toute l'organisation sur la page Sécurité de l'org du portail. L'export de conformité de cette page reprend chaque paramètre avec sa valeur actuelle, sa valeur à chaque niveau de sécurité et les mesures de l'annexe A ci-dessous, ce qui permet à un auditeur de rapprocher un échantillon de l'export de ce tableau. Voir [Sécurité de l'organisation](/fr/docs/organization-security).

| Paramètre | Clé d'export | Mesures de l'annexe A |
|---|---|---|
| Exiger l'authentification à deux facteurs | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Délai de grâce à deux facteurs (jours) | `identity.twoFactorGraceDays` | A.8.5 |
| Délai d'inactivité de la session (minutes) | `session.idleMinutes` | A.8.5 |
| Durée de la session (heures) | `session.absoluteHours` | A.8.5 |
| Durée maximale des jetons d'API (jours) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Les jetons d'API doivent expirer | `token.apiExpiryRequired` | A.5.18 |
| Durée maximale des autorisations d'agent (jours) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Les IA connectées ne peuvent pas demander la suppression d'originaux | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Durée maximale de la fenêtre sans surveillance (heures) | `console.unattendedMaxHours` | A.8.2 |
| E-mails de sécurité obligatoires | `notice.mandatorySecurityMails` | A.8.15 |
| Domaines d'invitation | `membership.inviteDomains` | A.5.16 |
| Verrouillage par inactivité du stockage, maximum (minutes) | `config.maxIdleLockMinutes` | A.8.5 |
| Fenêtre d'approbation, maximum (minutes) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Autorisation à risque | `config.dangerousAllow` | A.8.2 |
| Réinviter après un changement de clé | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimum de réauthentification | `config.stepupMinimum` | A.5.17, A.8.5 |
| Modes IA désactivés | `console.aiModesDisabled` | A.8.2 |
| Validité du pass SSH (jours) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Reprise du dépôt par une autre organisation | `repository.takeover` | A.5.15, A.5.18 |
| Démarrage le plus ouvert d'une copie d'une application | `exposure.copiesStart` | A.5.15 |
| Fermer automatiquement toute application en cas de faille critique | `exposure.autoClose` | A.8.16 |
| État le plus ouvert d'une application (pas encore proposé) | `exposure.appState` | A.5.15 |
| Exiger une passkey pour déverrouiller | `config.requirePasskey` | A.8.5 |
| Clé d'approbation distincte | `config.requireSeparateApprovalKey` | A.8.2 |
| Isolation par équipe | `config.teamIsolation` | A.5.15 |
| Contact sécurité | `notice.securityContact` | A.5.24 |

## Voir aussi

- [Vue d'ensemble de la conformité](/fr/docs/legal-overview)
- [Architecture](/fr/docs/architecture)
- [Dépôts](/fr/docs/repositories)
