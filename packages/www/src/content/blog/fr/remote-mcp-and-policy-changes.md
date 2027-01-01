---
title: "MCP distant : un agent qui ne lit que ce que sa personne peut lire"
description: "Donnez à un agent IA une URL plutôt qu'un terminal : il agit avec les mêmes droits que la personne qui l'a créé. Une configuration, une région, des jetons de courte durée."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: fr
audience: "Les équipes qui veulent confier l'exploitation de leurs serveurs à un agent IA sans lui remettre un shell ou un identifiant maître"
readerProblem: "Un agent connecté à l'infrastructure hérite généralement de bien plus d'accès que la tâche n'en demande, et un identifiant d'agent qui fuit peut tout ouvrir."
benefit: "Un agent n'atteint qu'une configuration, avec les droits de son créateur et rien de plus, et l'accès prend fin de lui-même."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
sourceHash: "d449abea6d55334a"
sourceCommit: "68b3981089cc7d0510c6f056c3e436bd850372b5"
---

> **En bref.** Pour les équipes qui veulent qu'un agent IA travaille sur leurs serveurs, l'inquiétude est simple : une fois connecté, que peut-il voir et modifier ? Avec le MCP distant, l'agent reçoit une URL qui donne accès à une seule configuration, il agit avec les droits de la personne qui l'a créée, et ses jetons durent au plus 1 heure.
>
> - Une autorisation donne accès à **une configuration** dans **une région**.
> - Les jetons d'accès durent **1 heure** au plus, les jetons de rafraîchissement **30 jours** au plus, et aucun ne survit à l'autorisation.
> - Une URL d'autorisation vit **7 jours** par défaut et **30 jours** au plus.

## Le problème

Un agent IA qui exploite une infrastructure a besoin d'un identifiant. Les choix habituels sont médiocres : un compte shell sur un serveur, ou un jeton d'API d'une portée bien plus large que la tâche. Dans les deux cas, l'agent peut lire ce que son opérateur n'a jamais voulu partager, et un identifiant copié continue de fonctionner jusqu'à ce que quelqu'un s'en aperçoive.

La question que pose un responsable sécurité n'est pas de savoir comment l'agent se connecte. C'est de savoir ce qu'il peut atteindre une fois connecté, et ce que coûte une fuite.

## Ce qui change

L'agent se connecte à une URL plutôt qu'à une machine. MCP (Model Context Protocol, la manière standard dont les clients IA appellent des outils) transporte les requêtes, et les appels d'outils s'exécutent sur l'exécuteur de l'organisation, pas sur un ordinateur portable.

- **L'agent est jugé comme sa personne.** La politique de l'organisation, restreinte par celle de l'équipe, fixe le plafond. L'agent n'agit que là où ce plafond et l'accord explicite d'un humain l'autorisent tous deux. Il ne peut ni modifier la politique, ni lire la valeur des secrets, ni élargir sa propre autorisation.
- **La portée est une seule configuration.** Un utilisateur qui a trois configurations crée trois autorisations. Un appel qui désigne une autre configuration est refusé avant toute exécution.
- **La portée est une seule région.** Une autorisation vit dans la région qui l'a créée. Une requête qui arrive dans une autre région reçoit en réponse la bonne URL et n'est pas relayée.
- **L'accès prend fin comme prévu.** Les jetons expirent avec l'autorisation, une autorisation révoquée s'arrête au prochain rafraîchissement de jeton, et présenter deux fois un jeton de rafraîchissement révoque l'autorisation.

La façon dont l'autorisation protège les clés de la configuration est décrite dans le [modèle de sécurité](/fr/docs/security-model).

## À quoi cela ressemble

1. Créez une autorisation pour une configuration dans le portail du compte. Choisissez une expiration, la lecture seule ou non, les outils autorisés, et les motifs de noms de machines et de dépôts.
2. Collez l'URL de l'autorisation dans le client MCP.
3. Les clients interactifs comme claude.ai se connectent via OAuth. Les agents sans interface utilisent le jeton bearer de l'autorisation.

Le serveur local, `rdc mcp serve`, reste disponible pour un agent qui tourne à côté de la CLI. Il fonctionne avec les accès de la machine sur laquelle il tourne, sous le même plafond de politique.

Quand une autorisation expire ou qu'une clé est renouvelée, les appels de l'agent échouent avec une erreur claire et un lien pour autoriser à nouveau : un agent périmé s'arrête au lieu de fonctionner à moitié.

## Preuves

Ces limites sont appliquées par le service et documentées dans la [référence du MCP distant](/fr/docs/ai-agents-mcp-remote) :

| Limite | Valeur |
|---|---|
| Configurations par autorisation | 1 |
| Régions par autorisation | 1 |
| Durée de vie du jeton d'accès | 1 heure ou le temps restant sur l'autorisation, selon ce qui est le plus court |
| Durée de vie du jeton de rafraîchissement | 30 jours ou le temps restant sur l'autorisation, selon ce qui est le plus court |
| Durée de vie de l'autorisation | 7 jours par défaut, 30 jours au plus |
| Débit | 60 appels par minute, 5 simultanés, par autorisation |

## Limites

- **Un identifiant d'accès qui fuit agit comme sa personne.** L'URL seule n'ouvre rien. Tant que l'autorisation n'a pas expiré ou n'a pas été révoquée, un identifiant d'accès qui a fuité peut faire ce que son créateur pouvait faire sur cette seule configuration. Il n'ouvre aucune autre configuration de l'organisation, ni rien en dehors de l'exécuteur de sa région.
- **La sortie des outils parvient au fournisseur du modèle.** Tout ce que l'agent lit part chez le fournisseur d'IA que l'utilisateur connecte. Rediacc ne choisit pas ce fournisseur.
- **Une politique enregistrée avant cette version est refusée.** Un propriétaire ou un administrateur doit la réécrire. Les écritures de configuration faites via l'exécuteur hébergé sont vérifiées par rapport au plafond de politique avant d'être enregistrées.
- **Les agents locaux gardent le même plafond.** `rdc config edit` est refusé à tout agent local, et aucune variable d'environnement ne l'autorise. Une personne l'exécute dans un terminal. Des champs isolés peuvent toujours être modifiés avec `rdc config field set`, un champ secret seulement avec sa valeur actuelle.

## Prochaine étape

La mise en place prend quelques minutes et commence par la [configuration du serveur MCP](/fr/docs/ai-agents-mcp).
