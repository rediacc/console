---
title: Opérations agentiques
description: Constats, le babysitter d'équipe, chats automatisés, la fenêtre sans surveillance et la clé machine avec leurs risques, étiquettes de stack et Partager un retour dans le portail web Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: fr
sourceHash: "17d41d0fb69cd96a"
sourceCommit: "22965a8093b04bca39db5ec0fa47924c44ed51c9"
---

# Opérations agentiques

Les opérations agentiques transforment les problèmes des machines d'une équipe en travail que l'équipe peut voir et traiter : un service arrêté, un conteneur qui plante en boucle, une sauvegarde en échec, un composant exposé ou un agent défaillant ouvrent chacun un chat partagé. Les vérifications qui les détectent sont déterministes et n'appellent aucun modèle. Un modèle ne tourne qu'après le clic d'une personne.

## Constats

Chaque problème est un constat avec une source, un code, une gravité et un sujet. Les sources sont advisory, health, backup, forensics et feedback. La gravité est info, warning, error ou critical.

Chaque code correspond à une classe de correctif qui décide de l'autonomie de l'agent :

- **Auto-safe.** Réparations à faible risque, comme redémarrer un conteneur ou élaguer des images inutilisées. Elles peuvent s'exécuter en présence d'un membre de l'équipe et dans une fenêtre sans surveillance.
- **Auto-with-backup.** S'exécute uniquement après un snapshot réussi et uniquement après qu'une personne a répondu à la carte de question.
- **Operator-only.** Le chat affiche la commande exacte et ne l'exécute jamais.

Toute stratégie de correctif d'un avis de sécurité sort des classes automatiques et fait toujours l'objet d'une question. Voir [Avis de sécurité](/fr/docs/security-advisories).

Le serveur détient les codes, les gravités, les états et les sujets hachés, de sorte que les compteurs et les listes de chats survivent à un rechargement, à l'appareil d'un autre membre et à un déverrouillage expiré. Les noms de dépôts et de conteneurs, les lignes de journal et tout autre détail restent dans le corps chiffré du chat et ne sont lisibles qu'une fois la configuration déverrouillée.

Un constat est open, fixing, fixed, snoozed ou dismissed. Un constat qui disparaît met son chat à jour en résolu et le conserve.

Les échecs de sauvegarde arrivent sous la forme d'un code de motif issu d'une liste fixe, par exemple stockage injoignable, authentification échouée, quota dépassé, snapshot échoué ou délai dépassé. Le détail en texte libre est chiffré sur la machine avec la clé publique de la configuration et ne la quitte jamais en clair.

## Le babysitter d'équipe

Un administrateur de l'équipe règle l'intervalle de vérification dans les paramètres de l'équipe : désactivé, toutes les 15 minutes, 30 minutes, 1 heure ou 4 heures. La valeur par défaut est désactivé.

Les vérifications s'exécutent dans le navigateur d'un membre de l'équipe qui a la console ouverte et déverrouillée. Sans un tel membre, rien ne s'exécute. Avec un intervalle de 1 heure, un conteneur arrêté à 09:10 ouvre un chat avant 10:10.

Chaque équipe a un bail de vérification. Une session déverrouillée le réclame, le renouvelle chaque minute et le libère au verrouillage ou à la fermeture. La session d'un second membre voit le bail et reste inactive, si bien qu'une vérification ne s'exécute jamais deux fois. Si le titulaire ferme l'onglet, le bail expire et une autre session déverrouillée prend le relais.

Une exécution lit la santé des machines, la santé des dépôts, l'analyse forensique des conteneurs en échec et l'état des sauvegardes de l'équipe, associe chaque résultat à un constat et ne publie sur le serveur que des codes, des gravités et des sujets hachés.

## Chats automatisés

Chaque constat ouvert, nouveau ou modifié, ouvre ou met à jour exactement un chat automatisé. Le chat commence par un texte déterministe construit à partir du constat, par exemple le conteneur, son dépôt, le code de sortie et les dernières lignes du journal.

Les chats automatisés sont partagés avec toute l'équipe et listés dans la section **Automatisés** de l'historique des chats, au-dessus de Épinglés, avec la gravité et l'état de chacun. Tout membre peut en ouvrir un et lui écrire.

Une réponse est le clic de consentement qui lance le modèle chez le fournisseur d'IA propre à ce membre. Un correctif auto-safe apparaît comme une action en un clic. Tout autre correctif passe par la carte de question, et une carte destinée à l'approbateur reçoit la réponse d'un administrateur de l'équipe. Voir [Approbations](/fr/docs/security-advisories#approvals).

Une prise en charge marque le membre qui travaille sur un constat, de sorte qu'un second membre voit qui s'en occupe et rejoint le même chat au lieu d'en ouvrir un autre.

## La fenêtre sans surveillance

Par défaut, rien ne se passe tant que personne n'est présent. Un administrateur de l'équipe peut autoriser l'agent à continuer de travailler pendant une fenêtre fixe.

Au déverrouillage, l'administrateur coche **Laisser l'agent travailler en l'absence de tous** et choisit 8, 12 ou 24 heures. La case de danger doit d'abord être cochée. Cette case est décochée au départ, et l'acceptation est enregistrée avec la version du texte, l'heure, l'utilisateur et l'organisation. Une nouvelle version du texte redemande avant l'utilisation suivante.

Pendant la fenêtre :

- L'exécuteur garde la clé de configuration en mémoire seulement, jamais sur disque, jusqu'à la fin de la fenêtre.
- Il exécute les vérifications à l'intervalle de l'équipe et n'applique que des correctifs auto-safe.
- Tout autre correctif, toute stratégie d'avis et tout choix susceptible de faire perdre des données attend sous forme de carte de question dans le chat automatisé, et les administrateurs de l'équipe reçoivent un avis et une alerte.
- L'exécuteur envoie un battement toutes les 2 minutes. Une fenêtre sans battement depuis 10 minutes est marquée arrêtée, un constat agent-stopped s'ouvre, et l'administrateur qui l'a ouverte ainsi que les administrateurs de l'équipe sont alertés.

À la fin de la fenêtre, l'exécuteur ne démarre aucun nouveau travail et demande à l'administrateur qui l'a ouverte : continuer jusqu'à la fin de la tâche en cours, ou supprimer le conteneur maintenant. Continuer laisse la tâche en cours se terminer pendant 2 heures au plus, puis supprime le conteneur. Dans les deux cas, la clé est abandonnée et l'historique de chat de l'agent est conservé.

### Risques

Tant que personne ne surveille, l'agent peut arrêter un service, supprimer des données qu'un correctif touche ou appliquer une modification erronée. Rediacc utilise l'IA, et l'IA peut se tromper. Les Conditions de Rediacc s'appliquent à tout ce que l'agent fait dans une fenêtre.

Le mode reste désactivé sur toutes les installations tant que le texte de consentement en vigueur n'est pas marqué comme relu par Rediacc. D'ici là, l'option est désactivée avec ce motif.

Les étapes qui font perdre des données ne sont jamais couvertes par une fenêtre, une autorisation ou une délégation. Chacune pose sa propre question au moment de s'exécuter.

## La clé machine permanente

Un propriétaire de l'organisation peut à la place opter pour une clé détenue par la machine, qui déverrouille une copie de la clé de l'organisation pour des vérifications sans surveillance et sans fenêtre. Elle a la même limite auto-safe et la même barrière de relecture.

Son texte de danger est plus strict : la clé sur la machine peut lire toutes les configurations de l'organisation jusqu'à sa révocation. L'acceptation est enregistrée séparément, la clé est listée avec un bouton Révoquer, et une clé volée est une violation dont le propriétaire est informé par l'avis de violation existant. Il ne faut l'activer que sur une machine de confiance physique et administrative.

## Étiquettes de stack

Les étiquettes de stack nomment les composants qu'un dépôt exécute, par exemple nginx, postgres ou php. Elles indiquent à Rediacc quelles alertes de sécurité concernent le dépôt, afin qu'un correctif urgent parvienne d'abord à la bonne équipe et que l'agent parte du bon composant. Elles sont stockées en clair.

Les étiquettes proviennent d'une liste fixe de composants utilisée par les avis. Deux façons de les définir :

- **Proposer des étiquettes.** Un clic sur un dépôt lance une courte conversation avec l'agent, qui lit les fichiers compose, les images, les processus en cours et les gestionnaires de paquets. Un document qui ne fait que mentionner une technologie n'est pas une preuve : une étiquette exige un processus en cours, une couche d'image ou un paquet installé. Chaque étiquette proposée porte une ligne de preuve.
- **Choisir à la main.** Tout composant de la liste peut être ajouté ou retiré sans l'agent.

La proposition s'affiche avant tout enregistrement. Chaque étiquette est approuvée, modifiée ou rejetée.

## Partager un retour

**Partager un retour** se trouve dans le menu plus de la zone de saisie, avec sa propre icône. Lorsqu'un exécuteur plante, qu'un tour échoue ou qu'une erreur de page survient, le chat affiche une petite carte qui demande s'il faut partager un retour. Aucun appel au modèle n'a lieu avant le clic sur la carte.

L'agent interroge l'utilisateur au moyen de cartes de question : ce qui était attendu, ce qui a échoué et comment cela pourrait être mieux. Il rédige ensuite un rapport dont les détails sensibles sont masqués. Le brouillon peut être modifié, et rien n'est envoyé à Rediacc avant son approbation. Une conversation qui a connu un véritable échec produit toujours un brouillon qui nomme cet échec.

## La note sur l'IA

Une ligne sous la barre du chat indique « Rediacc utilise l'IA et peut faire des erreurs. » et renvoie vers cette page.
