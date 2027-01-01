---
title: "Modèle de sécurité : agents et politique"
description: "Ce qu'une autorisation d'agent et une URL MCP distante peuvent atteindre, leur durée, et comment la politique de l'organisation et de l'équipe les limite."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: fr
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Modèle de sécurité : agents et politique

Un agent IA se connecte à Rediacc par une URL MCP distante. Cette page indique ce que cette URL peut atteindre et quelle politique la limite. Le modèle plus large figure dans [Modèle de sécurité](/fr/docs/security-model).

## Agents et MCP distant

![Flux MCP distant](/img/security-remote-mcp-flow.svg)

Une autorisation d'agent est le détenteur de clé derrière une URL MCP distante. Elle ouvre une configuration, ou seulement les machines et les dépôts que l'autorisation désigne. Une autorisation qui désigne des machines et aucun dépôt donne accès aux dépôts qui se trouvent sur ces machines. Elle ne porte jamais la clé d'organisation. Un agent lit au plus ce que lit sa personne. Le service de commandes hébergé peut conserver les parties ouvertes dans sa mémoire vive entre les appels jusqu'à la fin de l'autorisation ([détails](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Durée.** Une URL vit 7 jours par défaut et 30 jours au plus, puis expire ou est révoquée. Un client qui détient une autorisation expirée est invité à autoriser de nouveau.
- **Portée.** Une autorisation atteint une seule configuration dans une seule région (eu, us ou asia). Une URL présentée à une autre région est refusée, en nommant la bonne région, et jamais transmise. Les installations sur site forment une seule région.
- **Approbation.** Un agent n'agit que là où un accord explicite de l'humain et le plafond de politique l'autorisent tous deux. Certaines étapes attendent l'approbation d'une personne, et d'autres étapes peuvent s'exécuter sans question.
- **Limites.** Un agent ne peut ni modifier la politique, ni lire les valeurs des secrets, ni élargir sa propre autorisation.
- **Rayon d'impact.** L'URL seule n'ouvre rien. Un identifiant d'accès divulgué agit comme cet utilisateur sur sa seule configuration jusqu'à l'expiration ou la révocation de l'autorisation. Révoquez l'autorisation depuis le portail du compte.

La sortie des outils atteint le fournisseur de modèle que l'utilisateur connecte, que Rediacc ne choisit pas. Voir [Sécurité des agents IA](/fr/docs/ai-agents-safety).

### Sur site

Les installations sur site n'ont aucun composant hébergé sur le chemin. L'accès à l'hôte remplace la frontière du service hébergé, et les appels d'outils s'exécutent sur le propre service de commandes du client.

## Politique

![Plafond de politique](/img/security-policy-ceiling.svg)

Un agent n'agit que là où l'accord explicite de l'humain et l'intersection des politiques de l'organisation et de l'équipe l'autorisent tous deux.

La politique est un enregistrement scellé distinct. Le serveur ne peut pas le lire, et un enregistrement rejoué ou échangé échoue au contrôle d'intégrité.

- **Qui l'écrit.** Seul un propriétaire ou un administrateur de l'organisation écrit la politique de l'organisation. Un administrateur d'équipe, un propriétaire ou un administrateur écrit la politique de cette équipe.
- **Comment.** Une écriture exige la 2FA, une session élevée et une approbation.
- **Qui la lit.** Chaque membre et chaque service de commandes qui le sert.
- **Verrous.** Un paramètre que l'organisation verrouille est ignoré dans une politique d'équipe.
- **Pas de politique.** Une configuration sans enregistrement de politique utilise une valeur par défaut selon le rôle : les propriétaires et les administrateurs peuvent agir, les membres non. Par le service de commandes, même un propriétaire ou un administrateur ne modifie une application originale qu'avec une passkey pour cette seule étape. Elle est demandée dans la console web, y compris sur la carte de l'assistant, et `rdc --proxy` affiche un lien vers la page d'approbation. Une IA connectée ne modifie aucun original.

## Voir aussi

- [Modèle de sécurité](/fr/docs/security-model)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
- [Modèle de sécurité : console et navigateur](/fr/docs/security-model-console)
