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
sourceHash: "e6ce3d4fb23bbd02"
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
3. Cliquez sur **Exécuter**. Lorsque la commande demande d'abord, la question s'affiche sur la page sous le formulaire ([Approbations](#approvals)). La commande et les clés des parties de la configuration que le service ouvre pour elle voyagent chiffrées vers le service de commandes, et la sortie revient en flux. Voir [ce qu'ouvre le service de commandes hébergé, et pendant combien de temps](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copiez la ligne de commande CLI équivalente affichée sur le formulaire dans un terminal ou un script.

Une exécution s'affiche sous forme de carte, avec ses étapes et son résultat sous **Exécution** et le texte produit sous **Sortie**. Une commande longue continue en arrière-plan, et la page peut être quittée. Si la configuration se verrouille entre-temps, la carte demande le déverrouillage puis continue.

Les sélecteurs filtrent de façon dépendante : choisir une machine restreint le sélecteur de dépôts à celle-ci, et un constructeur de références compose `name:tag@machine`. Certains sélecteurs exécutent une commande en direct, par exemple les conteneurs d'une machine.

Beaucoup de commandes qui modifient la configuration, comme `config set` ou `machine add`, s'exécutent aussi sur le service de commandes. Le service renvoie la modification, et le navigateur la vérifie et l'enregistre. Les commandes qui ne peuvent pas s'y exécuter, comme `config edit`, vont à l'éditeur de configuration de la console, où la modification est chiffrée et envoyée. Voir [Proxy et exécuteur](/fr/docs/proxy-and-executor) pour savoir quelles commandes s'exécutent à distance.

## Saisir une commande

La zone de texte de l'assistant accepte aussi les commandes, sur sa propre page et dans le panneau à côté de toutes les autres pages. Une ligne qui commence par `rdc` s'exécute directement, et aucun modèle n'est sollicité. La saisie de `/` ouvre un menu avec les commandes et les recettes. Voir [Commandes dans la zone de texte](/fr/docs/ai-console#commands-in-the-text-box).

## Recettes

Une recette guide à travers une tâche, une question à la fois, par exemple un premier serveur, une copie d'une application ou une sauvegarde avec son test. Les recettes se trouvent au-dessus de la liste de toutes les commandes, sous **Premiers pas**, dans un chat vide et dans le menu derrière `/`.

1. Choisissez une recette. Une carte indique ce qu'elle fait, quelles commandes elle exécute ici et ce qui reste ensuite.
2. Répondez à chaque question par **Oui** ou **Pas maintenant**. Seul ce qui manque sur ce système est demandé, et chaque commande demande les approbations qu'il lui faut toujours.
3. À la fin, la recette propose de supprimer ce qu'elle a créé ou de le conserver.

Une recette continue quand une autre page est ouverte. **Pas maintenant** y met fin et nomme ce qui a été créé jusque-là.

## Approbations

Une commande dangereuse modifie ou supprime des données sur une machine ou un dépôt et exige une approbation.

- **Mode sûr (par défaut).** La console affiche la commande complète et demande un toucher de la clé d'approbation, valable une seule fois pour cette commande. Une commande qui détruit quelque chose demande aussi le nom de sa cible, saisi à la main.
- **Autorisation à risque.** Lorsque l'organisation l'active, un membre l'active pour 15 minutes à 8 heures. Une bannière indique l'heure de fin, et l'autorisation prend fin plus tôt lorsque la configuration se verrouille.
- **Non couvert.** Les dépôts grand et les suppressions de dépôts entiers demandent aussi une approbation pendant que l'Autorisation à risque est activée, et l'Autorisation à risque ne couvre pas les commandes qu'une IA propose. L'IA vous demande votre accord avant certaines étapes, et d'autres étapes peuvent s'exécuter sans question.

Par défaut, la passkey de déverrouillage approuve aussi. Voir [Clés de déverrouillage et clés d'approbation](/fr/docs/config-storage#unlock-keys-and-approval-keys).

## Ajouter une machine

Le service de commandes ne se connecte qu'aux machines dont l'identité d'hôte est enregistrée. Pour une nouvelle machine, la console affiche l'empreinte, et un administrateur la confirme une fois. Une clé d'hôte modifiée est refusée jusqu'à ce qu'un administrateur confirme la nouvelle.

## Naviguer

- **Commandes**, dans le menu, rassemble les recettes, une tuile pour chaque type de ressource et toutes les commandes.
- **Les pages de ressources** listent les machines, les dépôts et les tâches, avec les commandes attachées comme actions.
- **[Tâches](/fr/docs/portal-runs)** conserve les commandes des 30 derniers jours, pour revoir un résultat et relancer une commande.

## Voir aussi

- [Stockage de configuration](/fr/docs/config-storage)
- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
- [Modèle de sécurité](/fr/docs/security-model)
