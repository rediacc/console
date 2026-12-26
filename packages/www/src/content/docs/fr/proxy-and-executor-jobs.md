---
title: Tâches, tickets et interrogation
description: Comment les commandes du plan machine s'exécutent comme des tâches, comment les clients se rattachent de nouveau, et ce qui arrive aux étapes de suivi
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: fr
sourceHash: "5d54f2b562339fb8"
sourceCommit: "f7237bd431fa9f155c41dfb4eae3ee1551734c3b"
---

# Tâches, tickets et interrogation

Chaque commande du plan machine s'exécute sur la machine comme une tâche. Une connexion interrompue n'arrête jamais le travail, et tout client peut reprendre la tâche par son identifiant. Pour le modèle d'exécution, voir [Proxy et exécuteur](/fr/docs/proxy-and-executor).

## Fenêtre de rattachement

L'exécuteur diffuse les événements d'une tâche pendant 20 secondes au plus, avec un battement de cœur toutes les 10 secondes lorsque rien ne se passe.

- Une tâche qui se termine dans la fenêtre renvoie son résultat dans la même requête.
- Une tâche plus longue renvoie `state: running` avec l'identifiant de la tâche, après une ligne qui nomme la machine et les tâches qui se chevauchent éventuellement.

Le client interroge ensuite les événements postérieurs à la dernière ligne vue, en espaçant les demandes entre les réponses vides, et peut annuler la tâche. Les deux appels appliquent la même politique que la commande qui l'a démarrée.

## Gérer les tâches depuis la CLI

Chaque invocation écrit un ticket dans le répertoire de configuration de la CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` se termine avec le code de sortie de la tâche. Si la tâche a réussi mais qu'une étape de suivi a échoué ou est encore en attente, la commande se termine avec le code 1. Ctrl-C pendant un suivi se détache sans annuler.

## Étapes de suivi

Le travail qui suit une tâche, comme enregistrer un résultat dans la configuration ou afficher une liste, est une **étape** enregistrée sur le ticket et sur la machine. Une étape s'exécute une seule fois, à l'endroit qui voit le premier la fin de la tâche : la commande elle-même, `rdc job wait`, l'avis affiché par la commande suivante, ou l'interrogation de l'exécuteur.

- Une étape de succès ne s'exécute que si la tâche a réussi. Une étape d'échec, comme un retour arrière, ne s'exécute que si elle a échoué ou a été annulée.
- Une tâche qui se termine dans la fenêtre de rattachement termine ses étapes même si le client s'est déconnecté.
- Les étapes ne s'exécutent que pour la configuration qui a démarré la tâche. Toute autre configuration affiche `N steps pending for config <name>`.
- L'avis de la commande suivante exécute les étapes en attente pendant 20 secondes au plus, uniquement en exécutions texte interactives. Avec `-o json`, `-q` ou MCP, il n'exécute rien et affiche `steps pending: rdc job wait <id>` sur stderr.
- Une étape qui s'exécute après la fin de sa commande ne fait rien si ce à quoi elle était destinée a changé depuis. Avant de supprimer quelque chose définitivement, elle pose la question à une personne devant un terminal ; quand aucune personne ne peut répondre, elle ne le supprime pas et indique la commande à exécuter.
- Tant que des étapes attendent, le service continue de fonctionner, mais les noms DNS, la synchronisation des certificats, la liste des URL après `repo up`, les planifications de sauvegarde d'un fork, d'une migration ou d'une restauration, et l'enregistrement de base du prochain envoi sont retardés. `rdc job list` affiche `steps pending`.

## Tâches qui se chevauchent

Un démarrage qui chevauche une tâche active sur le même dépôt ou la même machine affiche un avertissement avec la commande qui s'y rattache. Lorsque la politique de chevauchement refuse le démarrage, la commande se termine avec 15 (`BUSY`) et le refus liste les tâches qui se chevauchent.

## Commandes qui ne sont pas des tâches

Les commandes interactives (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), les transferts côté client (`repo sync upload`, `download` et `status`, `backup upload` et `download`), les commandes `job`, `serve`, `cluster kubeconfig` et `machine access push` ne s'exécutent pas comme des tâches. Les étapes OpenTofu locales de `machine provision` et `deprovision` s'exécutent sur le client. Toute autre commande du plan machine est une tâche.

## Rétention

| Tâche | Conservée pendant |
|---|---|
| Tâche terminée en lecture seule | 1 heure |
| Toute autre tâche terminée | 7 jours |
| Tâche avec une étape non réclamée | 7 jours |
| Tâche en cours | Jamais collectée |

Le spool contient au plus 2000 tâches terminées et 256 Mio, les plus anciennes en premier, en sautant les tâches ayant des étapes non réclamées. La collecte s'exécute au démarrage d'une tâche, au plus une fois par heure.

## Voir aussi

- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
- [Console web](/fr/docs/web-console)
- [Accès et passes de machine](/fr/docs/proxy-and-executor-access)
