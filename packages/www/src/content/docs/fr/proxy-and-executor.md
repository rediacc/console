---
title: Proxy et exécuteur
description: Comment les commandes du navigateur et des clients légers s'exécutent par un service de commandes qui prouve son identité et ne voit que ce dont chaque commande a besoin
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: fr
sourceHash: "4fcfedce94f27ac6"
sourceCommit: "a084c802ff374ed7b66ac79a1a6bf0f82657d717"
---

# Proxy et exécuteur

Par défaut, `rdc` s'exécute sur la machine de l'opérateur avec sa configuration et ses clés SSH et se connecte directement aux serveurs. Le modèle proxy sépare cela en deux : un client léger et un **service de commandes** (l'exécuteur) qui effectue le travail. Le bouton Exécuter de la [console web](/fr/docs/web-console) et l'option `--proxy` de la CLI sont tous deux des clients légers et parlent le même protocole.

## Intention de commande

Un client léger envoie l'identifiant de la commande (son chemin dans le contrat de la CLI, par exemple `repo up`) et ses paramètres. Le service de commandes résout la commande dans le même contrat et l'exécute par sa propre connexion SSH. La sortie est renvoyée au client en flux.

Le service de commandes est la CLI démarrée comme serveur avec `rdc serve`, selon l'un de deux emplacements :

- **`--mode daemon`** s'exécute sur un hôte que l'organisation contrôle et s'enrôle comme n'importe quelle CLI (voir [Enrôlement et synchronisation](/fr/docs/config-storage-sync)). Le SSH ne quitte jamais le réseau de l'organisation, et aucun système de Rediacc ne voit de secret. Il exige `REDIACC_TOKEN` défini avec un jeton de compte disposant des portées `proxy:exec` et `audit:write`, créé par un propriétaire ou un administrateur, et il écoute sur `127.0.0.1` sauf si `--host` en décide autrement. Une adresse autre que de bouclage est refusée, sauf si `--tls-cert` et `--tls-key` sont fournis : le daemon sert alors du HTTPS, si bien que les jetons porteurs ne traversent jamais un réseau en clair.
- **`--mode container`** s'exécute dans un conteneur à clé d'organisation hébergé par région. Il ne détient aucune clé de configuration et ne reçoit que ce dont chaque commande a besoin.

## Sessions hébergées

Le service de commandes hébergé ne reçoit jamais la clé de l'organisation.

1. **Identité prouvée.** Le service signe son offre de session, et le navigateur ou la CLI vérifie la signature par rapport à des clés intégrées au client. Une offre réécrite échoue à la vérification et rien ne lui est envoyé.
2. **Session liée.** Le matériel envoyé pour une session, une organisation et une cible ne s'ouvre pas dans une autre.
3. **Matériel par commande.** Pour chaque commande, le client envoie la commande, son approbation et uniquement les secrets dont elle a besoin, comme l'adresse et la clé SSH de la machine cible. Le service les abandonne à la fin de la commande.
4. **Sortie scellée.** La sortie revient chiffrée : le serveur de comptes et la périphérie ne transportent donc que du texte chiffré.
5. **Limites.** Une session se termine après 30 minutes d'inactivité, après 8 heures au plus, et lorsque la configuration se verrouille dans le navigateur.

Une session appartient à une autorisation et à une équipe. Un utilisateur présent dans deux équipes obtient deux sessions avec deux configurations, et la configuration d'une équipe n'est jamais servie à l'autre. Une autorisation dure 30 minutes à partir de sa dernière utilisation. Lorsque l'exécuteur ne connaît plus une session (`EXECUTOR_SESSION_UNKNOWN`, par exemple après un redémarrage), la CLI en ouvre une nouvelle et relance la commande une fois.

Les commandes dangereuses portent une approbation signée par la clé d'approbation du membre pour exactement cette commande, et le service exécute chaque approbation une seule fois. Le travail sans surveillance, comme les routines planifiées et les autorisations d'agent, ne reçoit que les machines et les dépôts approuvés pour lui. Les données d'exécution propres à l'hôte dans une configuration n'atteignent jamais le service.

## Modifications de la configuration

Une commande qui modifie la configuration, comme `repo create`, `repo fork` ou `repo delete`, enregistre la modification dans le magasin de configuration avant de toucher à une machine. Le service hébergé l'envoie avec l'accès en écriture propre à l'autorisation, dans les limites de ce que l'équipe du membre peut modifier, et une modification simultanée depuis un autre appareil est fusionnée puis retentée. Lorsque la modification ne peut pas être enregistrée, la commande s'arrête avant tout travail sur une machine et signale `CONFIG_WRITE_UNAVAILABLE` ou `CONFIG_WRITE_FAILED`, de sorte qu'aucun volume ni fork n'existe sans entrée de configuration. Un délai dépassé ou un flux interrompu ne supprime jamais l'entrée d'un dépôt dont la tâche pourrait encore tourner. Une commande qui écrit échoue aussi avec `AUDIT_UNAVAILABLE` lorsque son événement d'audit ne peut pas être livré.

## Ce qui peut s'exécuter par un proxy

Chaque commande du contrat porte un indicateur `proxyCapable`, et le service de commandes l'applique quoi que le client envoie.

| Type de commande | Compatible proxy |
|---|:---:|
| Plan machine, non interactif (déploiement, sauvegarde, état, journaux) | Oui |
| Plan configuration (la console web les route vers son éditeur de configuration) | Non |
| Interactif (terminaux, sessions VS Code) | Non, il n'y a pas de TTY |
| Transferts côté client comme `rdc repo sync` | Non, l'exécuteur n'a pas accès aux fichiers du client |

La console web lit le même indicateur pour décider si une commande obtient un bouton Exécuter.

## Machines connues et accès

Le service de commandes refuse une machine sans identité d'hôte enregistrée (`SSH_HOST_KEY_UNPINNED`). Enregistrez-la une fois avec `rdc machine scan-keys <machine>`, ou confirmez l'empreinte dans la console web. Les passes de machine, les restrictions d'adresse source et leurs erreurs sont décrites dans [Accès et passes de machine](/fr/docs/proxy-and-executor-access).

## Tâches

Chaque commande du plan machine s'exécute comme une tâche sur la machine : une connexion interrompue n'arrête donc jamais le travail. Les tâches courtes renvoient leur résultat dans la même requête, et les plus longues renvoient un identifiant de tâche à interroger ou à attendre. Voir [Tâches, tickets et interrogation](/fr/docs/proxy-and-executor-jobs).

## Voir aussi

- [Console web](/fr/docs/web-console)
- [Stockage de configuration](/fr/docs/config-storage)
- [Modèle de sécurité](/fr/docs/security-model)
