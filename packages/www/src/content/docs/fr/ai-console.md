---
title: L'IA dans le portail web
description: Le chat de l'assistant console, la liste des fournisseurs d'IA et la page d'utilisation et de crédits IA du portail web Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 13
language: fr
sourceHash: "ec4ebd23e579d14a"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# L'IA dans le portail web

Le portail web propose trois pages d'IA : le chat de l'assistant, la liste des fournisseurs sur laquelle le chat s'appuie, et une page qui indique l'utilisation des modèles et le solde de crédits Rediacc AI. Chaque section ci-dessous précise à quoi sert la page et ses actions principales.

## Chat de l'assistant

Le chat de l'assistant, à l'adresse **/account/console/ai**, est une conversation avec un modèle capable de lire et d'exploiter l'infrastructure de l'organisation à l'aide des mêmes commandes que celles de la [console web](/fr/docs/web-console). Il sert à poser des questions comme « quels dépôts tournent ? », « quand chaque sauvegarde a-t-elle eu lieu pour la dernière fois ? » ou « quelque chose est-il en mauvais état ? », puis à agir sur la réponse.

Actions principales :

- **Poser une question ou donner une instruction.** Le champ de saisie envoie un message, et Stop interrompt une réponse encore en cours de diffusion. Des suggestions de départ, affichées dans un chat vide, couvrent les machines, les dépôts, les sauvegardes et l'état de santé.
- **Ajouter du contexte.** Un chat ouvert depuis la page d'une machine ou d'un dépôt peut joindre cette ressource, ce qui évite d'avoir à citer des noms.
- **Choisir le modèle et l'effort.** Les deux sélecteurs reprennent par défaut le réglage du profil du fournisseur et s'appliquent au message suivant.
- **Approuver les commandes.** Chaque commande proposée par l'assistant qui modifie ou supprime des données demande sa propre approbation : le chat affiche la commande complète, et une pression avec la clé d'approbation exécute exactement cette commande, une seule fois. Cela vaut dans tous les modes, Dangerously allow compris, si bien que l'assistant n'exécute jamais une commande dangereuse sans la pression d'une personne. Voir [Approbations](/fr/docs/config-storage#approvals).
- **Modifier et créer des branches.** Un message modifié conserve la version précédente, et les flèches de version permettent de passer d'une branche à l'autre.
- **Gérer l'historique.** Les conversations sont classées par utilisation récente ; elles peuvent être épinglées, rouvertes et supprimées. Rouvrir une conversation enregistrée exige que la configuration soit déverrouillée.

Le chat lit son profil d'IA dans la configuration chiffrée : l'envoi est donc désactivé tant que la configuration est verrouillée. Pour le déverrouillage, voir [Stockage de configuration](/fr/docs/config-storage). Les compteurs de tokens à côté d'une réponse indiquent les tokens d'entrée et de sortie, et une pastille de crédit affiche le solde lorsque Rediacc AI est le fournisseur.

## Fournisseurs d'IA

La liste des fournisseurs, à l'adresse **/account/console/ai-providers**, détermine les modèles que l'assistant peut utiliser. Chaque fournisseur est un profil : un préréglage (par exemple Anthropic ou un point de terminaison personnalisé), une URL de base, un modèle, une taille de sortie maximale et un effort par défaut facultatif. Les clés sont écrites dans la configuration chiffrée et ne sont jamais envoyées à Rediacc.

Actions principales :

- **Ajouter un fournisseur** ouvre le formulaire de profil, et Modifier change un profil existant. Une clé laissée vide conserve celle qui est enregistrée.
- **Tester** lance un véritable appel au cours duquel le modèle doit appeler un outil de test puis répondre. Le résultat indique la réussite ou l'échec avec sa raison, le statut HTTP, la latence et les capacités observées (streaming, outils).
- **Définir par défaut** désigne le profil avec lequel l'assistant démarre.
- **Supprimer** retire le profil de la configuration.

Les fournisseurs sont rattachés à une configuration. Les fournisseurs de l'organisation s'appliquent à toutes les équipes qui n'ont pas les leurs, et les fournisseurs d'équipe sont prioritaires pour cette équipe. Les propriétaires et les administrateurs gèrent les fournisseurs de l'organisation, et les administrateurs d'équipe ceux de leur équipe. Une organisation peut aussi restreindre les modèles que ses membres peuvent utiliser, depuis le bloc de politique des modèles de la même page.

## Utilisation de l'IA et crédits

La page **/account/ai-credits**, présentée comme l'onglet IA des paramètres du compte, indique à quoi les modèles ont servi et quel est le solde de crédits Rediacc AI. Elle sert à contrôler les coûts et à repérer un consommateur inattendu.

Actions principales :

- **Choisir une période.** Le sélecteur de période définit la fenêtre de tous les tableaux.
- **Lire l'utilisation.** L'utilisation est ventilée par jour, par modèle et par membre, avec les appels, les appels en échec et les tokens d'entrée, de sortie et en cache. Un propriétaire ou un administrateur voit tous les membres sur tous les fournisseurs, et un membre ne voit que sa propre utilisation.
- **Exporter en CSV** télécharge l'utilisation de la période.
- **Lire le solde de crédits.** Sur les offres qui incluent Rediacc AI, le solde et les lots de crédits indiquent ce qui a été attribué, la date d'expiration de chaque lot et son état (actif, expiré ou remboursé). Un solde bas est signalé, et les crédits s'ajoutent via le support. Lorsque Rediacc AI est désactivé pour l'organisation, ou suspendu pour tout le monde, la page l'indique.

L'utilisation des clés de fournisseur propres à l'organisation figure aussi sur cette page, que l'offre inclue ou non des crédits Rediacc AI.
