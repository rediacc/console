---
title: Proxy et exécuteur
description: Comment les commandes du navigateur et des clients légers s'exécutent par un service de commandes qui prouve son identité avant que quoi que ce soit lui soit envoyé
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: fr
sourceHash: "fdd407b762b26c62"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Proxy et exécuteur

Par défaut, `rdc` s'exécute sur la machine de l'opérateur avec sa configuration et ses clés SSH et se connecte directement aux serveurs. Le modèle proxy sépare cela en deux : un client léger et un **service de commandes** (l'exécuteur) qui effectue le travail. Le bouton Exécuter de la [console web](/fr/docs/web-console) et l'option `--proxy` de la CLI sont tous deux des clients légers et parlent le même protocole.

## Intention de commande

Un client léger envoie l'identifiant de la commande (son chemin dans le contrat de la CLI, par exemple `repo up`) et ses paramètres. Le service de commandes résout la commande dans le même contrat et l'exécute par sa propre connexion SSH. La sortie est renvoyée au client en flux.

Le service de commandes est la CLI démarrée comme serveur avec `rdc serve`, selon l'un de deux emplacements :

- **`--mode daemon`** s'exécute sur un hôte que l'organisation contrôle et s'enrôle comme n'importe quelle CLI (voir [Enrôlement et synchronisation](/fr/docs/config-storage-sync)). Le SSH ne quitte jamais le réseau de l'organisation, et aucun système de Rediacc ne voit de secret. Il exige `REDIACC_TOKEN` défini avec un jeton de compte disposant des portées `proxy:exec` et `audit:write`, créé par un propriétaire ou un administrateur, et il écoute sur `127.0.0.1` sauf si `--host` en décide autrement. Une adresse autre que de bouclage est refusée, sauf si `--tls-cert` et `--tls-key` sont fournis : le daemon sert alors du HTTPS, si bien que les jetons porteurs ne traversent jamais un réseau en clair.
- **`--mode container`** s'exécute dans un conteneur que Rediacc héberge dans chaque région, avec un conteneur distinct pour chaque organisation. Il ne stocke aucune clé de configuration. Il ouvre des parties de la configuration dans sa mémoire vive pendant qu'il travaille : [ce qu'il ouvre, et pendant combien de temps](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Sessions hébergées

Le service de commandes hébergé ne reçoit jamais la clé de l'organisation.

1. **Identité prouvée.** Le service signe son offre de session, et le navigateur ou la CLI vérifie la signature par rapport à des clés intégrées au client. Une offre réécrite échoue à la vérification et rien ne lui est envoyé.
2. **Session liée.** Le matériel envoyé pour une session, une organisation et une cible ne s'ouvre pas dans une autre.
3. **Clés pour des parties de la configuration.** Pour chaque commande, le client envoie la commande, son approbation et les clés des parties de la configuration que le service ouvre pour elle. Le service conserve ces parties jusqu'à ce que la commande soit terminée. Le chat IA, les exécutions planifiées et le MCP distant ont [leurs propres règles](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Sortie scellée.** La sortie revient chiffrée : le serveur de compte et la périphérie ne transportent donc que du texte chiffré.
5. **Limites.** Une session se termine après 30 minutes d'inactivité, après 8 heures au plus, et lorsque la configuration se verrouille dans le navigateur.

Une session appartient à une autorisation et à une équipe. Un utilisateur présent dans deux équipes obtient deux sessions avec deux configurations, et la configuration d'une équipe n'est jamais servie à l'autre. Une autorisation dure 30 minutes à partir de sa dernière utilisation. Lorsque l'exécuteur ne connaît plus une session (`EXECUTOR_SESSION_UNKNOWN`, par exemple après un redémarrage), la CLI en ouvre une nouvelle et relance la commande une fois.

Les commandes dangereuses portent une approbation signée par la clé d'approbation du membre pour exactement cette commande, et le service exécute chaque approbation une seule fois. Le travail sans surveillance, comme les routines planifiées et les autorisations d'agent, reçoit les machines et les dépôts approuvés pour lui, avec la clé SSH, les paramètres et la partie d'état de la configuration.

## Modifications de la configuration

Une commande qui ajoute un dépôt à la configuration, comme `repo create` ou `repo fork`, enregistre la modification dans le magasin de configuration avant de toucher à une machine. `repo delete` agit d'abord sur la machine et modifie la configuration ensuite. Si cette modification ne peut pas être enregistrée, l'entrée reste, et un second `rdc repo delete` sans `--proxy` règle la situation. Le service hébergé ne détient aucune clé permettant d'enregistrer une configuration. Il renvoie la modification, et le navigateur ou `rdc` la vérifie et l'enregistre, dans les limites de ce que l'équipe du membre peut modifier. Une modification simultanée depuis un autre appareil est fusionnée puis retentée. Une modification faite par MCP distant attend, scellée, qu'une personne l'approuve dans le navigateur. Lorsqu'un nouveau dépôt ne peut pas être enregistré, la commande s'arrête avant tout travail sur une machine et signale `CONFIG_WRITE_UNAVAILABLE` ou `CONFIG_WRITE_FAILED`, de sorte qu'aucun volume ni fork n'existe sans entrée de configuration. Un délai dépassé ou un flux interrompu ne supprime jamais l'entrée d'un dépôt dont la tâche pourrait encore tourner. Une commande qui écrit échoue aussi avec `AUDIT_UNAVAILABLE` lorsque son événement d'audit ne peut pas être livré.

## Ce qui peut s'exécuter par un proxy

Chaque commande du contrat porte un indicateur `proxyCapable`, et le service de commandes l'applique quoi que le client envoie.

| Type de commande | Compatible proxy |
|---|:---:|
| Plan machine, non interactif (déploiement, sauvegarde, état, journaux) | Oui |
| Plan configuration, marquées dans le contrat pour l'usage à distance (comme `config show`, `config set`, `machine add`) | Oui |
| Plan configuration, non marquées (comme `config edit` ; la console web les route vers son éditeur de configuration) | Non |
| Interactif (terminaux, sessions VS Code) | Non, il n'y a pas de TTY |
| Transferts côté client comme `rdc repo sync` | Non, l'exécuteur n'a pas accès aux fichiers du client |

La console web lit le même indicateur pour décider si une commande obtient un bouton Exécuter.

## Approbation par passkey avec `--proxy`

Lorsqu'une commande exige une passkey, par exemple pour modifier une application originale, `rdc --proxy` affiche le lien de la page d'approbation, un code QR et un code de correspondance, puis attend. La page montre le même code de correspondance ; les deux sont à comparer avant de confirmer. L'approbation vaut exactement pour cette commande, qui s'exécute alors une fois. Une commande qui pose une question se termine sans rien modifier. Un oui lance une nouvelle exécution avec sa propre approbation. Certaines commandes ne peuvent pas être approuvées ainsi et sont refusées, notamment celles qui ne nomment aucun serveur, comme celles d'un cluster ou d'un datastore, ainsi que `rdc repo migrate`. Un agent IA ou un script sans terminal n'est pas sollicité.

## Machines connues et accès

Le service de commandes refuse une machine sans identité d'hôte enregistrée (`SSH_HOST_KEY_UNPINNED`). Enregistrez-la une fois avec `rdc machine scan-keys <machine>`, ou confirmez l'empreinte dans la console web. Les passes de machine, les restrictions d'adresse source et leurs erreurs sont décrites dans [Accès et passes de machine](/fr/docs/proxy-and-executor-access).

## Tâches

Chaque commande du plan machine s'exécute comme une tâche sur la machine : une connexion interrompue n'arrête donc jamais le travail. Les tâches courtes renvoient leur résultat dans la même requête, et les plus longues renvoient un identifiant de tâche à interroger ou à attendre. Voir [Tâches, tickets et interrogation](/fr/docs/proxy-and-executor-jobs).

## Voir aussi

- [Console web](/fr/docs/web-console)
- [Stockage de configuration](/fr/docs/config-storage)
- [Modèle de sécurité](/fr/docs/security-model)
