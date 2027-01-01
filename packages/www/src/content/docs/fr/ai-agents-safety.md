---
title: Sécurité et garde-fous des agents IA
description: "Comment Rediacc empêche les assistants de programmation IA de divulguer des secrets, d'écraser des identifiants ou d'élever leurs privilèges : une décision unique pour chaque surface, un accord explicite plus un plafond de politique, et un journal d'audit chaîné par hachage."
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: fr
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Lorsque Claude Code, Cursor, Gemini CLI, Copilot CLI ou un assistant similaire pilote `rdc`, la CLI le détecte et applique des règles plus strictes que pour un humain devant son clavier. Les garde-fous tiennent même lorsque l'agent tente de les contourner par la persuasion.

## Ce que les agents peuvent et ne peuvent pas faire

- **Autorisé :** lire la configuration avec les secrets masqués (`config show`, `config field get`), et `config field set` lorsque seuls des champs publics changent, ou lorsque le bon `--current` l'accompagne.
- **Refusé, avec une alternative humaine :** tout `--reveal` (utilisez `--digest`), et `term connect <machine>` sans dépôt (forkez un dépôt et connectez-vous au fork).
- **Refusé, sans dérogation :** `config edit` sous toutes ses formes, `config field rotate`, la restauration de la sauvegarde d'une configuration et `vault disable`. Il en va de même pour la modification de la politique, du serveur de compte, du rattachement au stockage de configuration, de l'adresse d'un fournisseur d'IA, de la source d'un module de fournisseur cloud ou du chemin du programme que rdc installe sur les machines. C'est un humain qui le fait dans un terminal.
- **Refusé sans accord explicite :** modifier un dépôt grand (de production), modifier qui peut se connecter à une machine (`config access`, `machine access`), et les opérations de cycle de vie des clusters ou des datastores.

Chaque refus est écrit dans le [journal d'audit](/fr/docs/ai-agents-safety-audit). Les modifications de la configuration entière n'ont aucun chemin pour les agents, car la configuration contient la clé de disque de chaque dépôt.

## Comment les agents sont détectés

La CLI traite un processus comme un agent lorsque `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` ou `COPILOT_CLI` vaut `1`, ou que `CURSOR_TRACE_ID` est défini, dans son propre environnement ou, sous Linux, dans l'environnement d'un processus parent quelconque : un agent qui efface ses propres variables est donc quand même détecté. La détection ne peut pas être désactivée, et les appels MCP distants comptent toujours comme des appels d'agent.

## Une seule décision : accord explicite et plafond de politique

La CLI, les deux serveurs MCP, `rdc --proxy` et la console web partagent une même décision, de sorte qu'ils refusent et autorisent les mêmes choses. Un agent n'agit que lorsque les deux conditions sont réunies.

1. **Le plafond de politique.** La politique de l'organisation, restreinte par celle de l'équipe, décide quelles commandes, machines et quels dépôts un appelant peut utiliser, et si les modifications de dépôts grand et les opérations de cluster sont autorisées. Sans enregistrement de politique, les propriétaires et les administrateurs peuvent agir, pas les membres. Par le service de commandes, une modification d'une application originale exige alors la passkey d'une personne pour cette seule étape. Aucune IA connectée ne fait une telle modification, et aucune tâche qui s'exécute sans personne non plus. Seuls les propriétaires et les administrateurs écrivent la politique de l'organisation d'une configuration stockée, un administrateur d'équipe peut aussi écrire la politique de cette équipe, et un fichier de configuration local peut porter sa propre politique, que `rdc` ne laisse modifier que par un humain ([Modèle de sécurité](/fr/docs/security-model#policy)).
2. **L'accord explicite de l'humain.** À l'intérieur du plafond, un humain désigne le dépôt grand ou le cluster que l'agent peut modifier.
   - **Agents locaux :** exportez `REDIACC_ALLOW_GRAND_REPO` (noms de dépôts, ou `*`) ou `REDIACC_ALLOW_CLUSTER_OPS` (noms de clusters, ou `*`) dans le terminal, puis lancez l'agent. Une variable que l'agent définit en cours de session ne compte pas.
   - **Agents distants :** les accords font partie de l'autorisation ([Serveur MCP distant](/fr/docs/ai-agents-mcp-remote)).

Un accord n'élargit jamais le plafond. Les forks n'exigent aucun accord, et un dépôt que la CLI ne peut pas identifier compte comme grand.

La vérification est plus faible sous Windows que sous Linux et macOS. Si la CLI ne peut pas vérifier un accord, elle le rejette et indique que la vérification était indisponible ; réinstaller `rdc` règle le problème.

Une modification destructrice d'un dépôt grand, comme `repo delete`, demande encore confirmation d'abord : un client MCP affiche une invite, et dans la CLI l'humain relance la commande avec `--confirm-grand <repo>`.

Chaque refus porte un code d'erreur stable comme `POLICY_DENIED`, `GRAND_REPO_DENIED` ou `AGENT_OPT_IN_MISSING`, de sorte qu'un script se branche sur le code ([sortie JSON](/fr/docs/ai-agents-json-output)).

## Limites du modèle comportemental

Les garde-fous sont comportementaux, non cryptographiques. Un agent qui s'exécute sous le même utilisateur que le fichier de configuration peut lire et modifier ce fichier directement, y compris sa politique locale. Pour une application cryptographique, utilisez le [stockage de configuration chiffré](/fr/docs/config-storage), où le serveur refuse une écriture dont la précondition `--current` ne correspond pas.

## Ce que Rediacc n'isole pas

Les garde-fous protègent les ressources propres à Rediacc, pas les services tiers dont les identifiants se trouvent dans un dépôt. Un fork copie le disque du parent, fichiers `.env` compris. Voir [Secrets, masquage et forks](/fr/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Voir aussi

- [Secrets et masquage](/fr/docs/ai-agents-safety-secrets)
- [Journal d'audit](/fr/docs/ai-agents-safety-audit)
- [Configuration du serveur MCP](/fr/docs/ai-agents-mcp)
- [Modèle de sécurité](/fr/docs/security-model)
