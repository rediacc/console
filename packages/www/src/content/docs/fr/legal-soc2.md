---
title: "Conformité SOC 2"
description: "Comment le journal d'audit, le workflow de changement et les contrôles d'accès de Rediacc appuient les preuves des critères des services de confiance SOC 2."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: fr
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2 est un cadre d'attestation de l'AICPA. Un auditeur vérifie si les contrôles d'une organisation fonctionnent selon cinq critères des services de confiance : sécurité, disponibilité, intégrité du traitement, confidentialité et vie privée. Référence : [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc ne détient pas de rapport SOC 2 pour l'outillage auto-hébergé et ne peut pas rendre une organisation conforme. Il fournit des mesures techniques et des preuves qu'un auditeur peut échantillonner.

## Correspondance avec les critères

| Critères | Capacité de Rediacc |
|----------|--------------------|
| Sécurité (CC6) | Chiffrement au repos par dépôt, accès aux machines par clé SSH, un daemon Docker et un réseau par dépôt. Les identifiants sont conservés dans la configuration du client. |
| Disponibilité (A1) | Sauvegardes chiffrées avec `rdc repo push` et `rdc repo pull`, et forks pour le retour arrière. Voir [Destinations de sauvegarde](/fr/docs/backup-destinations). |
| Intégrité du traitement (PI1) | Les hooks `up` et `down` du Rediaccfile rendent les déploiements reproductibles. `rdc repo admin validate` vérifie l'intégrité des dépôts. |
| Confidentialité (C1) | Chiffrement et isolation par dépôt. Le stockage de configuration est chiffré côté client, et le serveur ne détient que du texte chiffré. |
| Vie privée (P1-P8) | Les données des dépôts restent sur les machines du client, à l'exception des sauvegardes hébergées, qui sont chiffrées, et de ce que lisent [le service de commandes hébergé](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) et le chat IA. Les identifiants de chiffrement sont conservés dans la configuration du client. |

## Piste d'audit

Le journal d'audit enregistre :

- **Authentification.** Connexion, déconnexion, changements de mot de passe, changements de 2FA et révocation de session.
- **Autorisation.** Création et révocation de tokens d'API, changements de rôle et appartenance aux équipes.
- **Stockage de configuration.** Envois et récupérations, gestion des membres et échecs d'accès.
- **Licences.** Émission de licences et modifications d'abonnement.
- **Opérations sur les machines.** Création, démarrage, arrêt et suppression de dépôts, fork, envoi et récupération de sauvegardes, synchronisation de fichiers et sessions de terminal.

Les administrateurs de l'organisation filtrent par type et par date sur la page d'activité du portail et exportent du JSON pour leurs propres outils. Voir [Sécurité du compte](/fr/docs/account-security).

## Gestion des changements

Un fork offre un chemin de changement vérifiable à partir de l'état de production.

1. Forkez le dépôt de production avec `rdc repo fork`.
2. Appliquez et testez le changement sur le fork.
3. Promouvez le fork avec `rdc repo promote`.

Les opérations sur les machines sont enregistrées dans le journal d'audit avec un horodatage et l'identité de l'auteur. Les étapes d'approbation et de revue relèvent du processus propre à l'organisation, puisque le journal montre ce qui a été fait et non si cela a été approuvé.

## Contrôle d'accès

- **Machines.** Authentification par clé SSH.
- **Tokens d'API.** Permissions limitées et liaison facultative à l'IP. Les tokens sont révoqués lorsqu'un membre quitte l'équipe.
- **Dépôts.** L'accès à un dépôt n'accorde pas l'accès à un autre sur la même machine.
- **Stockage de configuration.** Tokens tournants et révocation immédiate des membres. Voir [Stockage de configuration](/fr/docs/config-storage).

## Paramètres de sécurité de l'organisation

Les propriétaires et les admins règlent ces contrôles pour toute l'organisation sur la page Sécurité de l'org du portail. L'export de conformité de cette page reprend chaque paramètre avec sa valeur actuelle, sa valeur à chaque niveau de sécurité et les critères ci-dessous, ce qui permet à un auditeur de rapprocher un échantillon de l'export de ce tableau. Voir [Sécurité de l'organisation](/fr/docs/organization-security).

| Paramètre | Clé d'export | Critères SOC 2 |
|---|---|---|
| Exiger l'authentification à deux facteurs | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Délai de grâce à deux facteurs (jours) | `identity.twoFactorGraceDays` | CC6.1 |
| Délai d'inactivité de la session (minutes) | `session.idleMinutes` | CC6.1 |
| Durée de la session (heures) | `session.absoluteHours` | CC6.1 |
| Durée maximale des jetons d'API (jours) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Les jetons d'API doivent expirer | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Durée maximale des autorisations d'agent (jours) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Les IA connectées ne peuvent pas demander la suppression d'originaux | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Durée maximale de la fenêtre sans surveillance (heures) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| E-mails de sécurité obligatoires | `notice.mandatorySecurityMails` | CC7.2 |
| Domaines d'invitation | `membership.inviteDomains` | CC6.2 |
| Verrouillage par inactivité du stockage, maximum (minutes) | `config.maxIdleLockMinutes` | CC6.1 |
| Fenêtre d'approbation, maximum (minutes) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Autorisation à risque | `config.dangerousAllow` | CC6.3, CC8.1 |
| Réinviter après un changement de clé | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimum de réauthentification | `config.stepupMinimum` | CC6.1 |
| Modes IA désactivés | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Validité du pass SSH (jours) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Reprise du dépôt par une autre organisation | `repository.takeover` | CC6.2, CC6.3 |
| Démarrage le plus ouvert d'une copie d'une application | `exposure.copiesStart` | CC6.1, CC6.6 |
| Fermer automatiquement toute application en cas de faille critique | `exposure.autoClose` | CC6.6, CC7.3 |
| État le plus ouvert d'une application (pas encore proposé) | `exposure.appState` | CC6.6 |
| Exiger une passkey pour déverrouiller | `config.requirePasskey` | CC6.1 |
| Clé d'approbation distincte | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Isolation par équipe | `config.teamIsolation` | CC6.1, CC6.3 |
| Contact sécurité | `notice.securityContact` | CC7.3 |

## Voir aussi

- [Vue d'ensemble de la conformité](/fr/docs/legal-overview)
- [Modèle de sécurité](/fr/docs/security-model)
- [Dépôts](/fr/docs/repositories)
