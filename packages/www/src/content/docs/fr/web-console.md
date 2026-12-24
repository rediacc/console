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
sourceHash: "e8f995153b58eca2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Console web

La console web est une interface de navigateur au-dessus de la CLI `rdc`, à `/account/console`. Elle est générée à partir du contrat de la CLI : chaque commande a donc un formulaire, une validation, des sélecteurs de ressources et un bouton Exécuter, et les nouvelles commandes apparaissent automatiquement.

La console est une fonctionnalité payante, masquée sur l'offre Gratuit, et soumise à des rôles : un administrateur de l'organisation contrôle donc qui la voit.

## Déverrouiller la configuration

La console lit les machines, les dépôts et les autres ressources dans le [stockage de configuration](/fr/docs/config-storage) chiffré et les déchiffre uniquement dans le navigateur.

- **Verrouillée**, le catalogue de commandes et tous les formulaires peuvent être parcourus.
- **Déverrouillée**, les commandes s'exécutent et les sélecteurs se remplissent à partir de la configuration. Déverrouillez avec une passkey PRF ou le code de récupération.

Un déverrouillage sert tous les onglets ouverts, et un rechargement reste déverrouillé. Les secrets apparaissent masqués, et une seule valeur à la fois est révélée pendant 2 minutes. La configuration se verrouille à la demande, à la déconnexion ou après la durée d'inactivité choisie par le membre (de 5 minutes à 4 heures, 30 par défaut), plafonnée par l'organisation. Lorsqu'une équipe détient plusieurs configurations, la console ouvre celle par défaut de l'équipe. Voir [Configurations par équipe](/fr/docs/config-storage#configs-per-team).

## Exécuter une commande

1. Trouvez la commande dans le catalogue ou avec la palette de commandes (Cmd-K ou Ctrl-K).
2. Remplissez le formulaire. Les sélecteurs listent les machines, les dépôts, les datastores, les stockages, les clusters, les fournisseurs cloud et les stratégies de sauvegarde, et une valeur saisie à la main est aussi acceptée.
3. Cliquez sur **Exécuter**. La commande et uniquement les secrets dont elle a besoin voyagent chiffrés vers le service de commandes, et la sortie revient en flux.
4. Copiez la ligne de commande CLI équivalente affichée sur le formulaire dans un terminal ou un script.

Les sélecteurs filtrent de façon dépendante : choisir une machine restreint le sélecteur de dépôts à celle-ci, et un constructeur de références compose `name:tag@machine`. Certains sélecteurs exécutent une commande en direct, par exemple les conteneurs d'une machine.

Les commandes qui ne font que modifier la configuration, comme la création d'une entrée de machine, ne s'exécutent pas à distance. La console les envoie à son éditeur de configuration, où la modification est chiffrée et envoyée comme n'importe quelle modification de configuration. Voir [Proxy et exécuteur](/fr/docs/proxy-and-executor) pour savoir quelles commandes s'exécutent à distance.

## Approbations

Une commande dangereuse modifie ou supprime des données sur une machine ou un dépôt et exige une approbation.

- **Mode sûr (par défaut).** La console affiche la commande complète et demande un toucher de la clé d'approbation, valable une seule fois pour cette commande.
- **Dangerously allow.** Lorsque l'organisation l'active, un membre l'active pour 15 minutes à 8 heures. Une bannière indique l'heure de fin, et il prend fin plus tôt lorsque la configuration se verrouille.
- **Non couvert.** Les dépôts grand et les suppressions de dépôts entiers demandent aussi une approbation pendant que Dangerously allow est activé, et Dangerously allow ne couvre pas les commandes qu'une IA propose.

Par défaut, la passkey de déverrouillage approuve aussi. Voir [Clés de déverrouillage et clés d'approbation](/fr/docs/config-storage#unlock-keys-and-approval-keys).

## Ajouter une machine

Le service de commandes ne se connecte qu'aux machines dont l'identité d'hôte est enregistrée. Pour une nouvelle machine, un administrateur confirme une fois l'empreinte que la console affiche. Une clé d'hôte modifiée est refusée jusqu'à ce qu'un administrateur confirme la nouvelle.

## Naviguer

- **Les pages de ressources** listent les machines, les dépôts et les tâches, avec les commandes attachées comme actions.
- **L'historique des exécutions** conserve les exécutions passées par session, pour revoir la sortie et relancer avec les mêmes paramètres.

## Voir aussi

- [Stockage de configuration](/fr/docs/config-storage)
- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
- [Modèle de sécurité](/fr/docs/security-model)
