---
title: Console web
description: Exécutez toute la CLI rdc depuis le navigateur avec des formulaires, des sélecteurs de ressources, des approbations et un historique des exécutions
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: fr
sourceHash: "ce58fbd1a08359b1"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Console web

La console web est une interface de navigateur au-dessus de la CLI `rdc`, à `/account/console`. Elle est générée à partir du contrat de la CLI : chaque commande a donc un formulaire avec validation et sélecteurs de ressources, et les nouvelles commandes apparaissent automatiquement. Chaque commande qui peut [passer par un proxy](/fr/docs/proxy-and-executor#what-can-run-through-a-proxy) a aussi un bouton **Exécuter**.

La console est une fonctionnalité payante, masquée sur le forfait Gratuit, et soumise à des rôles : un administrateur de l'organisation contrôle donc qui la voit.

## Déverrouiller la configuration

La console lit les machines, les dépôts et les autres ressources dans le [stockage de configuration](/fr/docs/config-storage) chiffré et les déchiffre dans le navigateur.

- **Verrouillée**, le catalogue de commandes et tous les formulaires peuvent être parcourus.
- **Déverrouillée**, les commandes s'exécutent et les sélecteurs se remplissent à partir de la configuration. Déverrouillez avec une clé de déverrouillage ou le code de récupération.

Un déverrouillage sert tous les onglets ouverts, et un rechargement reste déverrouillé. Les secrets apparaissent masqués, et une seule valeur à la fois est révélée pendant 2 minutes. La configuration se verrouille à la demande, à la déconnexion ou après la durée d'inactivité choisie par le membre (de 5 minutes à 4 heures, 30 minutes par défaut), plafonnée par l'organisation. Lorsqu'une équipe détient plusieurs configurations, la console ouvre celle par défaut de l'équipe. Voir [Configurations par équipe](/fr/docs/config-storage#configs-per-team).

## Exécuter une commande

1. Trouvez la commande dans le catalogue ou avec la palette de commandes (Cmd-K ou Ctrl-K).
2. Remplissez le formulaire. Les sélecteurs listent les machines, les dépôts, les datastores, les stockages, les clusters, les fournisseurs cloud et les stratégies de sauvegarde, et une valeur saisie à la main est aussi acceptée.
3. Cliquez sur **Exécuter**. La commande et les clés des parties de la configuration que le service ouvre pour elle voyagent chiffrées vers le service de commandes, et la sortie revient en flux. Voir [ce qu'ouvre le service de commandes hébergé, et pendant combien de temps](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copiez la ligne de commande CLI équivalente affichée sur le formulaire dans un terminal ou un script.

Les sélecteurs filtrent de façon dépendante : choisir une machine restreint le sélecteur de dépôts à celle-ci, et un constructeur de références compose `name:tag@machine`. Certains sélecteurs exécutent une commande en direct, par exemple les conteneurs d'une machine.

Beaucoup de commandes qui modifient la configuration, comme `config set` ou `machine add`, s'exécutent aussi sur le service de commandes. Le service renvoie la modification, et le navigateur la vérifie et l'enregistre. Les commandes qui ne peuvent pas s'y exécuter, comme `config edit`, vont à l'éditeur de configuration de la console, où la modification est chiffrée et envoyée. Voir [Proxy et exécuteur](/fr/docs/proxy-and-executor) pour savoir quelles commandes s'exécutent à distance.

## Approbations

Une commande dangereuse modifie ou supprime des données sur une machine ou un dépôt et exige une approbation.

- **Mode sûr (par défaut).** La console affiche la commande complète et demande un toucher de la clé d'approbation, valable une seule fois pour cette commande.
- **Autorisation à risque.** Lorsque l'organisation l'active, un membre l'active pour 15 minutes à 8 heures. Une bannière indique l'heure de fin, et l'autorisation prend fin plus tôt lorsque la configuration se verrouille.
- **Non couvert.** Les dépôts grand et les suppressions de dépôts entiers demandent aussi une approbation pendant que l'Autorisation à risque est activée, et l'Autorisation à risque ne couvre pas les commandes qu'une IA propose. L'IA vous demande votre accord avant certaines étapes, et d'autres étapes peuvent s'exécuter sans question.

Par défaut, la passkey de déverrouillage approuve aussi. Voir [Clés de déverrouillage et clés d'approbation](/fr/docs/config-storage#unlock-keys-and-approval-keys).

## Ajouter une machine

Le service de commandes ne se connecte qu'aux machines dont l'identité d'hôte est enregistrée. Pour une nouvelle machine, la console affiche l'empreinte, et un administrateur la confirme une fois. Une clé d'hôte modifiée est refusée jusqu'à ce qu'un administrateur confirme la nouvelle.

## Naviguer

- **Les pages de ressources** listent les machines, les dépôts et les tâches, avec les commandes attachées comme actions.
- **L'historique des exécutions** conserve les exécutions passées par session, pour revoir la sortie et relancer avec les mêmes paramètres.

## Voir aussi

- [Stockage de configuration](/fr/docs/config-storage)
- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
- [Modèle de sécurité](/fr/docs/security-model)
