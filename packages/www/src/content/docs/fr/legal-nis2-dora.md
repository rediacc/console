---
title: "NIS2 et DORA"
description: "Comment Rediacc répond aux exigences de la directive européenne NIS2 sur la cybersécurité et du règlement DORA sur la résilience opérationnelle numérique."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: fr
sourceHash: "a0e6498565264559"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

NIS2 et DORA fixent des exigences de cybersécurité et de résilience opérationnelle pour les secteurs critiques et le secteur financier de l'UE. Rediacc fournit des mesures techniques et des preuves d'incident. La classification en entité essentielle, les évaluations des risques et les déclarations restent à la charge de l'organisation.

## NIS2

La [Directive (UE) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) couvre les entités « essentielles » et « importantes ».

| Exigence | Capacité de Rediacc |
|-------------|--------------------|
| Gestion des risques (art. 21) | Chiffrement au repos par dépôt, isolation par dépôt, accès aux machines uniquement par SSH, journal d'audit. |
| Gestion des incidents (art. 21(2)(b)) | Sur les forfaits payants, enregistrements de flux réseau par dépôt à un niveau choisi pour chaque dépôt, et chronologie d'investigation. Les enregistrements de flux montrent le volume et la destination, pas le contenu. |
| Continuité des activités (art. 21(2)(c)) | `rdc repo push` et `rdc repo pull` vers des destinations de sauvegarde chiffrées, et forks pour le retour arrière. |
| Chaîne d'approvisionnement (art. 21(2)(d)) | Les données des dépôts restent sur les machines du client, à l'exception des sauvegardes hébergées et de ce que lisent [le service de commandes hébergé](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) et le chat IA. Les sauvegardes hébergées sont stockées chiffrées chez Cloudflare, une entreprise américaine. Le service de comptes de Rediacc reste un fournisseur, sauf si le client l'exploite lui-même. Avec Rediacc AI, Anthropic est un fournisseur de plus dans la chaîne. |
| Sécurité réseau (art. 21(2)(e)) | Un daemon Docker et un réseau par dépôt. |
| Chiffrement (art. 21(2)(h)) | Chaque dépôt chiffré au repos avec sa propre clé. Stockage de configuration chiffré côté client. |
| Contrôle d'accès (art. 21(2)(i)) | Clés SSH, tokens d'API limités avec liaison à l'IP, authentification à deux facteurs facultative. |
| Notification des incidents (art. 23) | Déclarer un incident lance les horloges de 24 heures et 72 heures. Le mois pour le rapport final court à partir de la notification. |

### Notification des incidents

Déclarer un incident enregistre le moment de la prise de connaissance et fait courir trois horloges à partir de là : 24 heures pour l'alerte précoce, 72 heures pour la notification, et un mois calendaire après la notification pour le rapport final. Chaque étape est préparée sous forme de rapport signé en PDF, JSON et STIX 2.1, avec une table de correspondance des champs vers la directive.

Le caractère significatif d'un incident, et ce qui est transmis au CSIRT ou à l'autorité compétente, restent l'appréciation et la déclaration du client. Voir [Réponse aux incidents](/fr/docs/incident-response) et [Rapports d'incident](/fr/docs/incident-reports).

## DORA

Le [Règlement (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) couvre les banques, les assureurs, les entreprises d'investissement et les prestataires de crypto-actifs.

| Exigence | Capacité de Rediacc |
|-------------|--------------------|
| Gestion du risque lié aux TIC (art. 6) | Chiffrement, isolation, journal d'audit et sauvegarde comme couche de contrôle technique. |
| Protection (art. 9) | Chiffrement au repos par dépôt, isolation par dépôt, accès uniquement par SSH. |
| Détection (art. 10) | Les détecteurs d'anomalies émettent un avis de sécurité pour un trafic inhabituel par rapport à une référence apprise pour chaque dépôt. Ils ne prouvent pas une violation et ne couvrent que les dépôts dont la capture de flux est active sur un forfait payant. Le journal d'audit permet une revue par utilisateur et par équipe. |
| Réponse et rétablissement (art. 11) | Forks pour le retour arrière et les tests de reprise, plus sauvegarde vers plusieurs destinations. |
| Risque lié aux tiers TIC (art. 28-30) | Les données des dépôts restent sur l'infrastructure de l'établissement, à l'exception des sauvegardes hébergées et de ce que lisent le service de commandes hébergé et le chat IA. Les sauvegardes hébergées sont stockées chiffrées chez Cloudflare, une entreprise américaine. L'utilisation du service de comptes de Rediacc peut tout de même devoir être enregistrée comme service TIC. |
| Tests de résilience (art. 24-27) | Testez sur un fork plutôt que sur la production. |

### Tester sur un fork

1. Forkez le dépôt de production avec `rdc repo fork`.
2. Exécutez les tests sur le fork.
3. Supprimez le fork avec `rdc repo delete name:tag`.

Le fork est une copie sur la même machine qui contient des données de production : les contrôles d'accès et tout assainissement s'y appliquent comme à la production.

## Voir aussi

- [Vue d'ensemble de la conformité](/fr/docs/legal-overview)
- [Destinations de sauvegarde](/fr/docs/backup-destinations)
- [Réponse aux incidents de sécurité](/fr/docs/security-incident-response)
