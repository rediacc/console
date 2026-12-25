---
title: Fenêtre sans surveillance et clé de machine
description: Laissez l'agent Rediacc continuer à travailler en l'absence de toute personne, pendant une fenêtre fixe ou avec une clé de machine, et les risques de chaque option.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: fr
sourceHash: "a90549edbe4dcd1a"
sourceCommit: "ad1f34d80f1620aa8fa9c49de96d59e6d4c5e49d"
---

Par défaut, rien ne se passe sur les machines d'une équipe en l'absence de toute personne. Un administrateur d'équipe peut autoriser l'agent à continuer à travailler sans surveillance pendant une fenêtre fixe, et un propriétaire d'organisation peut à la place activer une clé de machine, valable 30 jours au plus. Les deux ne s'appliquent qu'aux corrections sûres en automatique ([Opérations agentiques](/fr/docs/agentic-operations#findings)).

## Ouvrir une fenêtre

1. Au déverrouillage, un administrateur d'équipe coche **Laisser l'agent travailler en l'absence de toute personne**.
2. Choisissez 8, 12 ou 24 heures.
3. Lisez l'avertissement ci-dessous et cochez sa case. Elle est décochée au départ, et la fenêtre ne s'ouvre qu'une fois la case cochée. L'acceptation est enregistrée avec la version du texte, l'heure, l'utilisateur et l'organisation. Une nouvelle version du texte redemande l'accord avant l'utilisation suivante.

Pendant la fenêtre :

- L'exécuteur ouvre dans sa mémoire vive les machines et les dépôts approuvés, la clé SSH et les paramètres de la configuration ([détails](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). L'approbation reste scellée sur le serveur de comptes jusqu'à son expiration.
- Il exécute les vérifications à l'intervalle de l'équipe et n'applique que des corrections sûres en automatique.
- Toute autre correction et tout choix susceptible d'entraîner une perte de données attendent sous forme de carte de question dans la conversation automatisée, et les administrateurs d'équipe reçoivent une notification et une alerte.
- L'exécuteur fait un rapport toutes les 2 minutes. Une fenêtre silencieuse pendant 10 minutes est marquée comme arrêtée, un constat d'agent arrêté s'ouvre, et l'administrateur qui l'a ouverte ainsi que les administrateurs d'équipe sont alertés.

## Fin de la fenêtre

L'exécuteur ne démarre aucun nouveau travail et demande à l'administrateur qui a ouvert la fenêtre de choisir entre deux réponses. **Continuer jusqu'à la fin de la tâche en cours (2 heures au maximum)** laisse la tâche en cours continuer jusqu'à ce qu'elle soit finie, au plus tard jusqu'à l'expiration de l'approbation, puis supprime le conteneur. **Supprimer le conteneur maintenant** le supprime aussitôt. Lorsque le travail est terminé, l'exécuteur abandonne les parties ouvertes de la configuration. L'historique des conversations de l'agent est conservé.

## Risques

Lorsque personne ne surveille, l'agent peut arrêter un service, supprimer des données qu'une correction touche ou appliquer une mauvaise modification. Rediacc utilise l'IA, et l'IA peut faire des erreurs. Les Conditions d'utilisation de Rediacc s'appliquent à tout ce que l'agent fait pendant une fenêtre.

Les étapes qui entraînent une perte de données ne sont jamais couvertes par une fenêtre, une autorisation ou une délégation. Chacune pose sa propre question à l'exécution. Le mode reste désactivé pour chaque installation tant que le texte de consentement en vigueur n'est pas marqué comme relu par Rediacc, et l'option est désactivée avec ce motif d'ici là.

## La clé de machine

Un propriétaire d'organisation peut activer une clé détenue par une machine, pour des vérifications sans surveillance et sans fenêtre. Elle ouvre les machines et les dépôts approuvés, la clé SSH et les paramètres de la configuration, et elle ne contient pas la clé de l'organisation. Elle a la même limite de corrections sûres en automatique et le même verrou de relecture.

Le texte de risque est plus strict : tant qu'elle n'est pas révoquée et n'a pas expiré (après 30 jours au plus), la clé présente sur la machine peut ouvrir les machines et les dépôts approuvés avec leurs secrets. L'acceptation est enregistrée séparément, et la clé est listée avec un bouton **Révoquer**. Une clé volée est une violation, et le propriétaire en est informé par l'avis de violation. Ne l'activez que sur une machine de confiance physiquement et administrativement.

## Voir aussi

- [Opérations agentiques](/fr/docs/agentic-operations)
- [Avis de sécurité](/fr/docs/security-advisories)
- [Modèle de sécurité](/fr/docs/security-model)
