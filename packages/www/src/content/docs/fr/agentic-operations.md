---
title: Opérations agentiques
description: Constats, veille d'équipe, conversations automatisées, étiquettes de pile et partage de retours dans le portail web Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: fr
sourceHash: "65ce84b8bfcd76de"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Les opérations agentiques transforment les problèmes survenant sur les machines d'une équipe en travail que l'équipe peut voir et traiter. Chaque problème trouvé par les vérifications, comme un conteneur arrêté ou une sauvegarde en retard, ouvre une conversation partagée. Un avis de sécurité ouvre plutôt un dossier, et sa conversation démarre lorsqu'un membre sélectionne **Corriger avec l'IA**. Les vérifications qui détectent les problèmes sont déterministes et n'appellent aucun modèle. Un modèle ne s'exécute qu'après le clic d'une personne.

## Constats

Chaque problème est un constat avec une source (avis, santé, sauvegarde, investigation ou retour), un code, une gravité (info, avertissement, erreur ou critique) et un sujet. Un constat est ouvert, en correction, corrigé, reporté ou ignoré. Lorsqu'un constat disparaît, sa conversation est marquée comme résolue et conservée.

Chaque code correspond à une classe de correction qui limite l'autonomie de l'agent :

- **Sûr en automatique.** Réparations à faible risque, comme le redémarrage d'un conteneur ou le nettoyage des images inutilisées. Elles s'exécutent en présence d'un membre de l'équipe et dans une [fenêtre sans surveillance](/fr/docs/agentic-operations-unattended).
- **Automatique avec sauvegarde.** S'exécute uniquement après un instantané réussi et après qu'une personne a répondu à la carte de question.
- **Opérateur uniquement.** La conversation affiche la commande exacte et ne l'exécute jamais.

Les corrections d'avis ne sont jamais automatiques ([Avis de sécurité](/fr/docs/security-advisories)).

Le serveur ne détient que les codes, les gravités, les états et des sujets hachés. Les noms de dépôts, les noms de conteneurs et les lignes de journal restent dans le corps chiffré de la conversation, lisible uniquement lorsque la configuration est déverrouillée. Un échec de sauvegarde arrive sous forme de code de motif, et son détail en texte libre est chiffré sur la machine.

## Activer la veille d'équipe

1. Un administrateur d'équipe ouvre les paramètres de l'équipe.
2. Définissez l'intervalle de vérification : désactivé (par défaut), 15 minutes, 30 minutes, 1 heure ou 4 heures.

Les vérifications s'exécutent dans le navigateur d'un membre de l'équipe qui a la console ouverte et déverrouillée, et rien ne s'exécute sans un tel membre. Avec un intervalle de 1 heure, un conteneur arrêté à 09:10 ouvre une conversation avant 10:10. Une seule session déverrouillée exécute les vérifications à la fois.
## Conversations automatisées

Chaque constat ouvert, nouveau ou modifié, ouvre ou met à jour une conversation, qui commence par un texte déterministe indiquant par exemple le conteneur, le code de sortie et les dernières lignes de journal. Les conversations automatisées sont partagées avec l'équipe et listées dans la section **Automatisées** de l'historique des conversations, au-dessus des conversations épinglées.

Une réponse est le clic de consentement qui lance le modèle chez le fournisseur d'IA utilisé. Pour une correction sûre en automatique, **Corriger** marque le constat comme en cours de correction pour toute l'équipe et ouvre sa conversation. L'assistant vous demande votre accord avant certaines étapes, et d'autres étapes peuvent s'exécuter sans question ([Assistant Chat](/fr/docs/ai-console#assistant-chat)).

## Étiquettes de pile

Les étiquettes de pile nomment les composants qu'un dépôt exécute, comme nginx, postgres ou php. Elles acheminent les alertes de sécurité vers la bonne équipe. Elles sont stockées en clair et proviennent d'une liste fixe de composants.

1. Sélectionnez **Proposer des étiquettes** sur un dépôt. Une courte conversation avec l'agent lit les fichiers compose, les images et les processus en cours. Une étiquette exige comme preuve un processus en cours, une couche d'image ou un paquet installé, et chacune en porte une ligne.
2. Approuvez, modifiez ou rejetez chaque étiquette. Rien n'est enregistré avant.
3. Ou ajoutez et retirez des composants de la liste à la main, sans l'agent.

## Partager un retour

**Partager un retour** se trouve dans le menu plus du champ de saisie. Après un plantage de l'exécuteur, un tour en échec ou une erreur de page, la conversation affiche aussi une carte qui le propose, et aucun appel au modèle n'a lieu avant le clic sur la carte. L'agent pose quelques questions, puis rédige un rapport dont les détails sensibles sont masqués. Rien n'est envoyé avant l'approbation du brouillon.

Une ligne sous la barre de conversation indique « Rediacc utilise l'IA et peut faire des erreurs. » et renvoie à cette page.

## Voir aussi

- [Fenêtre sans surveillance et clé de machine](/fr/docs/agentic-operations-unattended)
- [Avis de sécurité](/fr/docs/security-advisories)
- [L'IA dans le portail web](/fr/docs/ai-console)
