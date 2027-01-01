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
sourceHash: "3d13867263b71051"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

# Avis de sécurité : contrôles et corrections

Le contrôle d'exposition indique si un dépôt est concerné. Les stratégies ci-dessous sont les corrections définies pour un dépôt concerné, chacune avec sa perte de données indiquée. La carte de questions qui les propose dans l'agent et l'approbation d'une correction par un administrateur d'équipe ([Avis de sécurité](/fr/docs/security-advisories#approvals)) sont prévues et pas encore branchées : aujourd'hui, une stratégie s'exécute avec les commandes `rdc` qu'elle nomme.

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
| Corriger sur un fork, puis promouvoir | Le fork est promu et les anciennes données conservées comme fork de sauvegarde | Les écritures entre le fork et la promotion |
| Promouvoir avec gel des écritures | Les écritures sont gelées, un dernier fork est corrigé et promu, puis les écritures reprennent | Aucune. L'interruption est égale à la durée du gel |
| Promouvoir avec rattrapage | Les modifications depuis le fork sont fusionnées avant la promotion | Possible, car la fusion travaille sur des fichiers. Pas pour les dépôts avec des volumes de bases de données ; rien ne l'impose encore |
| Blue-green par bascule de route | Le trafic bascule vers le fork corrigé et peut revenir aussitôt | Les écritures que le fork n'a pas vues |
| Canari | Une part pondérée du trafic va d'abord vers l'image corrigée. Dépôts de cluster uniquement | Aucune |
| Sauvegarde d'abord | Sauvegarder, appliquer sur place, restaurer en cas d'échec | Une restauration perd les écritures ultérieures |
| Atténuer sans mise à niveau | Une modification de configuration supprime le déclencheur | La disponibilité, pas les données |
| Ignorer, reporter ou accepter le risque | L'état du dossier change avec un motif | Aucune |

## Avant un fork de répétition

Prévu : l'agent posera deux questions avant un fork de répétition, recommandera le choix le plus restreint et affichera son invite de correction en lecture seule dans la conversation sous la forme « Prompt from Rediacc, revision N ». D'ici là, les deux se règlent à la main :

1. **Sortie réseau** du fork : un nouveau fork reçoit `registry` : le fork lui-même n'atteint donc rien à l'extérieur, et seul son démon Docker télécharge des images. Le fork lui-même peut toujours résoudre des noms via les serveurs de noms de sa machine, et `none` y met aussi fin. `rdc repo policy set <fork> --egress` définit `none`, `registry`, `open` ou une liste d'hôtes (le fork atteint les hôtes listés), voir [Sortie réseau d'un fork](/fr/docs/repositories-limits#fork-egress).
2. **Montage des données** : `rdc repo fork --read-only` exécute les conteneurs du fork sur une vue en lecture seule de ses données.

## Choisir

- Préférez la répétition lorsque le dépôt contient des données qui ne peuvent pas être reconstruites.
- Utilisez un gel des écritures lorsqu'aucune écriture ne doit être perdue et qu'une courte interruption est acceptable.
- Utilisez l'atténuation lorsqu'aucune version corrigée n'existe encore.

## Voir aussi

- [Avis de sécurité](/fr/docs/security-advisories)
- [Forks](/fr/docs/repositories)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
