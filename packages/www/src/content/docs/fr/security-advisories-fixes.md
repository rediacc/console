---
title: "Avis de sécurité : contrôles et corrections"
description: "Le contrôle d'exposition et les stratégies de correction que l'agent propose pour un dépôt concerné, ce que chacune fait aux données, et les questions posées avant un fork de répétition."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: fr
sourceHash: "66174d75f0915d59"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Avis de sécurité : contrôles et corrections

Le contrôle d'exposition indique si un dépôt est concerné. Lorsqu'il l'est, l'agent propose les stratégies adaptées, la recommandée en premier, sous la forme d'une carte de question avec un champ pour une réponse libre. La perte de données est indiquée sur chaque option. Un administrateur d'équipe répond à la carte ([Avis de sécurité](/fr/docs/security-advisories#approvals)).

## Contrôle d'exposition

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Le contrôle exécute la sonde de l'avis sur les conteneurs, sans appel à un modèle. Une sonde lit une version, une valeur d'environnement, une correspondance de configuration ou l'exposition d'un conteneur, avec uniquement des binaires de la liste d'autorisation, et sa signature est d'abord vérifiée. Chaque conteneur reçoit un verdict.

| Verdict | Signification |
|---|---|
| Exposé | Concerné et atteignable |
| Vulnérable, inaccessible | Concerné mais non atteignable |
| Non concerné | Non concerné |
| Inconnu | N'a pas pu être lu ; jamais considéré comme sûr |

La commande se termine avec le code `1` lorsqu'un dépôt n'a pas pu être lu.

## Stratégies

| Stratégie | Ce qui se passe | Perte de données |
|---|---|---|
| Répéter sur un fork, puis appliquer sur place | La correction s'exécute d'abord sur un fork, puis sur le dépôt après un instantané. Recommandée | Aucune en cas de succès. Un retour arrière perd les écritures ultérieures |
| Sur place avec un instantané | Instantané, application, vérification. Pour les montées de version de correctif | Un retour arrière perd les écritures ultérieures |
| Corriger sur un fork, puis promouvoir | Le fork est promu et les anciennes données conservées comme fork de sauvegarde | Les écritures entre le fork et la promotion. La carte indique l'écart en minutes |
| Promouvoir avec gel des écritures | Les écritures sont gelées, un dernier fork est corrigé et promu, puis les écritures reprennent | Aucune. L'interruption est égale à la durée du gel |
| Promouvoir avec rattrapage | Les modifications depuis le fork sont fusionnées avant la promotion | Possible, car la fusion travaille sur des fichiers. Désactivée pour les dépôts avec des volumes de bases de données |
| Blue-green par bascule de route | Le trafic bascule vers le fork corrigé et peut revenir aussitôt | Les écritures que le fork n'a pas vues |
| Canari | Une part pondérée du trafic va d'abord vers l'image corrigée. Dépôts de cluster uniquement | Aucune |
| Sauvegarde d'abord | Sauvegarder, appliquer sur place, restaurer en cas d'échec | Une restauration perd les écritures ultérieures |
| Atténuer sans mise à niveau | Une modification de configuration supprime le déclencheur | La disponibilité, pas les données |
| Ignorer, reporter ou accepter le risque | L'état du dossier change avec un motif | Aucune |

## Avant un fork de répétition

L'agent pose deux questions, et le choix le plus restreint est recommandé :

1. **Sortie réseau** du fork : registre uniquement, registre plus hôtes listés, Internet ouvert, ou aucune.
2. **Montage des données** : indique si les données du fork sont montées en lecture seule.

L'invite principale de correction apparaît en lecture seule dans la conversation sous la forme « Prompt from Rediacc, revision N ».

## Choisir

- Préférez la répétition lorsque le dépôt contient des données qui ne peuvent pas être reconstruites.
- Utilisez un gel des écritures lorsqu'aucune écriture ne doit être perdue et qu'une courte interruption est acceptable.
- Utilisez l'atténuation lorsqu'aucune version corrigée n'existe encore.

## Voir aussi

- [Avis de sécurité](/fr/docs/security-advisories)
- [Forks](/fr/docs/repositories)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
