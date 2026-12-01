---
title: Proxy et executor
description: Comment les commandes du navigateur et des clients légers s'exécutent via un service de commandes qui prouve son identité et ne voit que ce dont chaque commande a besoin
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: fr
sourceHash: "0d448b1249e0eae7"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Proxy et executor

Par défaut, `rdc` s'exécute sur la machine de l'opérateur, avec sa configuration et ses clés SSH, et se connecte directement aux serveurs. Le modèle proxy sépare ces deux rôles : un client léger, et un **service de commandes** (l'executor) qui fait le travail. Le bouton Exécuter de la [console web](/fr/docs/web-console) et l'option `--proxy` de la CLI sont deux clients légers, et ils parlent le même protocole réseau.

## Intention de commande

Un client léger envoie l'intention de commande : un identifiant de la commande (son chemin dans le contrat de la CLI, par exemple `repo up`) plus les paramètres. Le service de commandes retrouve la commande dans le même contrat, la résout vers la fonction côté serveur correspondante et l'exécute via sa propre connexion SSH. La sortie revient au client en flux.

Le service de commandes est la CLI elle-même, lancée comme serveur avec `rdc serve`. Il a deux emplacements possibles :

- **`--mode daemon`** : s'exécute sur un hôte que l'organisation contrôle, enrôlé sans interface comme n'importe quelle CLI (voir [Stockage de configuration](/fr/docs/config-storage)), et dérive donc lui-même la clé de configuration. SSH ne quitte jamais le réseau de l'organisation, et aucun système de Rediacc ne voit de secret.
- **`--mode container`** : s'exécute dans un conteneur à clé d'organisation, hébergé par région. Il ne détient aucune clé de configuration et ne reçoit que ce dont chaque commande a besoin.

## Sessions avec le service hébergé

Le service de commandes hébergé ne reçoit jamais la clé d'organisation. Chaque session se déroule ainsi :

1. **Identité prouvée.** Le service ouvre la session avec une offre signée par sa clé d'identité. Le navigateur et la CLI vérifient la signature avec les clés épinglées dans leur propre code, et contrôlent la session, l'organisation, la région cible et l'expiration. Une offre réécrite échoue au contrôle, et rien n'est scellé pour elle.
2. **Clé de session liée.** Le client et le service conviennent d'une clé de session liée à la session, à l'organisation et à la cible, de sorte que rien de ce qui est scellé pour une session ne s'ouvre dans une autre.
3. **Matériel par commande.** Pour chaque commande, le navigateur scelle la commande, son approbation et uniquement les secrets dont cette commande a besoin (l'adresse et la clé SSH de la machine cible, l'identifiant du dépôt). Le service les abandonne dès que la commande se termine.
4. **Sortie scellée.** La sortie revient scellée sous la même clé de session. Le serveur de compte et l'edge ne transportent que du texte chiffré.
5. **Limites.** Une session se termine après 30 minutes d'inactivité, au plus après 8 heures, et lorsque la configuration se verrouille dans le navigateur.

Les commandes dangereuses portent une approbation signée par la clé d'approbation du membre pour exactement cette commande, et le service exécute chaque approbation une seule fois. Les tâches sans surveillance, comme les routines planifiées et les délégations aux agents, ne reçoivent que les machines et dépôts approuvés pour elles.

La même identité d'utilisateur traverse chaque étape (ouverture de la session, scellement du matériel, exécution des commandes). Le serveur de compte ne transmet jamais sa propre identification au service. Pour chaque étape, il émet un token de courte durée attribué à l'utilisateur réel, et revérifie à chaque fois l'appartenance de cet utilisateur.

La moitié `state` d'une configuration (données d'exécution propres à l'hôte) ne parvient jamais au service.

## Uniquement des machines connues

Le service de commandes refuse une machine dont l'identité d'hôte n'est pas enregistrée (`SSH_HOST_KEY_UNPINNED`). Un administrateur l'enregistre une fois : la console web analyse la clé d'hôte de la machine et l'administrateur confirme l'empreinte, ou bien `rdc machine scan-keys <machine>` l'enregistre depuis la CLI. Une clé d'hôte modifiée est refusée tant qu'un administrateur n'a pas confirmé la nouvelle.

## Laissez-passer machine

Les personnes et le service de commandes atteignent les machines avec des laissez-passer machine : des certificats SSH d'environ 8 heures, signés par une autorité que détiennent les administrateurs de l'organisation. Les machines font confiance à l'autorité, pas à des clés individuelles. Un membre retiré perd l'accès aux machines à l'expiration de son laissez-passer, ou immédiatement grâce à la coupure d'urgence.

## Ce qui peut passer par un proxy

Toutes les commandes n'ont pas de sens à distance. Chaque commande du contrat porte un indicateur `proxyCapable`, et le service de commandes l'applique côté serveur, indépendamment de toute configuration de politique :

- Les **commandes du plan machine, non interactives** (déploiement, sauvegarde, statut, logs, etc.) sont compatibles avec le proxy.
- Les **commandes du plan configuration** ne le sont pas : elles modifient la configuration, ce qui sur ce chemin reste le travail du navigateur (la console web les route plutôt vers son éditeur de configuration).
- Les **commandes interactives** (terminaux, sessions VS Code) ne le sont pas : il n'y a pas de TTY sur ce fil.
- Les **commandes de transfert côté client** (`rdc repo sync`) ne le sont pas : elles déplacent des données entre le système de fichiers du *client* et une machine, et l'executor n'a pas accès aux fichiers du client.

La console web lit le même flag pour décider si une commande obtient un bouton Exécuter, mais l'executor refuse les commandes non compatibles quoi que le client envoie.

## L'executor simulé

En développement, quand aucun executor réel n'est configuré, le serveur de compte répond lui-même aux requêtes de commande avec des flux simulés et des données clairement fictives (noms de ressources préfixés par `mock-`). Cela permet d'exercer l'ensemble de la console, formulaires, flux et rendu des résultats compris, sans machine ni déverrouillage. L'exécution réelle nécessite un véritable executor.

## Restreindre l'origine des connexions de l'executor

Le bucket `access` de la configuration contient les plages sources IPv4 et IPv6 autorisées pour les clés SSH. Les plages peuvent être définies pour toute la configuration, par clé et par machine, de sorte qu'une machine n'accepte une clé que depuis les adresses d'où son executor se connecte.

- `rdc config access add <key> --public-key ... --hosted-executor` enregistre une clé et rattache les deux plages de l'executor hébergé : `104.28.0.0/16` et `2a09:bac0::/29`. Ce sont des plages de sortie Cloudflare observées, et non une liste publiée par Cloudflare ; elles peuvent donc changer.
- `rdc machine access set <machine> --key <key>` affecte une clé à une machine ; `--ipv4`, `--ipv6` et `--clear-ranges` ajustent les plages de cette machine.
- `rdc machine access push <machine>` écrit les lignes d'accès sur la machine, et `--dry-run` affiche le résultat sans rien modifier.
- `rdc machine access show <machine>` affiche les lignes d'accès en vigueur.

`machine setup` réapplique les lignes d'accès, ce qui permet à une machine reconstruite de retrouver ses restrictions.

Un push qui verrouillerait la session SSH en cours, parce que son adresse se situe hors des plages de la clé utilisée, est refusé avec `ACCESS_LOCKOUT`, et rien n'est écrit. Un push est refusé avec `ACCESS_FILE_CHANGED` lorsque le fichier a changé sur la machine entre-temps ; rien n'a été appliqué, le push peut donc être relancé sans risque.

## Jobs, tickets et interrogation

Chaque commande du plan machine s'exécute sur la machine comme un job : une unité systemd que renet gère, avec son statut et son journal d'événements conservés dans un spool sur la machine. Une connexion coupée n'arrête donc jamais le travail, et n'importe quel client peut reprendre le job grâce à son identifiant.

- **La fenêtre d'attachement.** L'exécuteur diffuse les événements d'un job pendant 20 secondes au plus, avec une ligne de pulsation toutes les 10 secondes tant que le flux reste silencieux. Un job qui se termine dans la fenêtre renvoie son résultat dans la même requête. Un job plus long renvoie un résultat avec `state: running` et l'identifiant du job, après une ligne `job` qui porte la machine et les jobs en chevauchement éventuels.
- **L'interrogation.** Le client demande ensuite à `GET /v1/jobs/<id>/poll` les événements postérieurs à la dernière ligne vue, avec le statut du job, et espace ses requêtes quand les réponses restent vides. `POST /v1/jobs/<id>/cancel` annule le job. Les deux routes appliquent la même politique que la commande qui a lancé le job, et l'interrogation qui voit la première un état terminal écrit l'événement d'audit une seule fois.
- **Les tickets.** Chaque invocation écrit aussi un ticket dans le dossier de configuration de la CLI (`jobs/<config>.jsonl`). `rdc job wait <id>` attend un job et se termine avec son code de sortie ; `rdc job list`, `status`, `logs`, `cancel` et `gc` gèrent le reste. Ctrl-C pendant un suivi détache sans annuler et sort avec 130. Un suivi dont la connexion n'a pas pu être rétablie sort avec 16 et conserve le ticket.
- **Les étapes.** Le travail qui suit un job, comme enregistrer un résultat dans la configuration ou afficher une liste, est une étape inscrite dans le ticket et dans le spool. Une étape s'exécute une fois, là où l'on voit le job se terminer en premier : la commande elle-même, `rdc job wait`, l'avis affiché par la commande suivante ou l'interrogation de l'exécuteur. La réclamation se fait sur la machine, si bien que deux observateurs n'exécutent jamais la même étape.
- **Les chevauchements.** Un démarrage qui chevauche un job actif sur le même dépôt ou la même machine affiche un avertissement avec la commande qui s'attache au job actif. Quand la politique de chevauchement refuse le démarrage, la commande se termine avec 15 (`BUSY`), et le refus indique les jobs en chevauchement dans `overlaps`.
- **Les étapes pendant l'absence du client.** Une étape de succès ne s'exécute que lorsque le job est `succeeded`, et une étape d'échec, comme un retour arrière, seulement lorsqu'il est `failed` ou annulé. Quand un job se termine dans la fenêtre d'attachement, l'exécuteur garde l'attachement même si son client se déconnecte et exécute les étapes, de sorte qu'une commande courte dont le client a perdu la réponse termine tout de même ses étapes. Les étapes ne s'exécutent que pour un observateur dont la configuration correspond à celle qui a lancé le job (l'exécuteur qui garde l'attachement les exécute sous cette configuration, la condition est donc remplie) ; toute autre configuration affiche `N steps pending for config <name>`. L'avis de la commande suivante exécute les étapes en attente pendant 20 secondes au plus après la sortie de cette commande, et seulement dans une exécution texte interactive. Avec `-o json`, `-q` ou MCP, il n'exécute rien et écrit `steps pending: rdc job wait <id>` sur stderr. Tant qu'aucun observateur n'a vu le job se terminer, le service continue de tourner, mais les étapes attendent : les noms DNS, la synchronisation des certificats et la liste des URL après `repo up`, les plannings de sauvegarde d'un fork, d'une migration ou d'une restauration, et l'enregistrement de base qui fait du prochain push un delta. `rdc job list` affiche `steps pending` jusqu'à leur exécution.
- **Les exceptions.** Les commandes interactives (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i` et `repo logs -f`), les transferts côté client (`repo sync upload`, `download` et `status`, ainsi que `backup upload` et `download`), les commandes `job`, `serve`, `vscode serve status` et `stop`, et les commandes qui ne font aucun appel à renet, comme `cluster kubeconfig` et `machine access push`, ne s'exécutent pas comme des jobs. Les tronçons OpenTofu locaux de `machine provision` et `deprovision` s'exécutent sur le client comme avant. Toute autre commande du plan machine est un job.
- **La rétention.** Un job en lecture seule terminé est gardé une heure, tout autre job terminé sept jours. Un job dont une étape n'a été réclamée par personne est gardé sept jours quelle que soit sa classe, et un job en cours n'est jamais supprimé. Le spool contient au plus 2000 jobs terminés et 256 Mio, les plus anciens partant d'abord ; les plafonds épargnent un job dont une étape n'a pas été prise en charge jusqu'à la fin de ses sept jours. Le nettoyage se déclenche au démarrage d'un job, une fois par heure au plus. L'unité systemd du job est arrêtée à la première lecture d'état ou passe de nettoyage qui le voit terminé.

## Voir aussi

- [Console web](/fr/docs/web-console), le client de navigateur construit sur ce modèle
- [Stockage de configuration](/fr/docs/config-storage), le magasin chiffré et ses clés
- [Modèle de sécurité](/fr/docs/security-model), ce que le service de commandes peut voir et ce qu'il ne peut pas voir
