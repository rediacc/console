---
title: L'IA dans le portail web
description: "Le chat IA du portail : ce qu'il peut faire, quand il demande avant de modifier ou non, les fournisseurs d'IA, l'utilisation et les crédits."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: fr
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Le portail web comporte trois pages d'IA : le chat de l'assistant, la liste des fournisseurs dans laquelle puise le chat, et une page qui indique l'utilisation des modèles et le solde de crédits de Rediacc AI. Le chat lit son profil d'IA dans la configuration chiffrée, de sorte que l'envoi est désactivé tant que la configuration est verrouillée ([Stockage de configuration](/fr/docs/config-storage)).

**Le chat modifie-t-il des choses sans demander ?** Certaines choses, oui. Il demande avant certaines étapes et effectue d'autres modifications sans question, comme des instantanés de sauvegarde, des forks et des modifications dans un fork. Les règles figurent sous [Chat de l'assistant](#assistant-chat).

## Chat de l'assistant

Le chat à l'adresse **/account/console/ai** est une conversation avec un modèle qui peut lire et exploiter l'infrastructure de l'organisation avec les mêmes commandes que la [console web](/fr/docs/web-console). Il répond à des questions comme quels dépôts tournent, quand chaque sauvegarde a eu lieu pour la dernière fois, ou si quelque chose est en mauvaise santé, et agit selon la réponse.

1. Ouvrez le chat et saisissez une question ou une instruction. Stop interrompt une réponse encore en cours de diffusion. Les [commandes](#commands-in-the-text-box) vont dans la même zone.
2. Pour éviter de nommer une ressource, ouvrez le chat depuis la page d'une machine ou d'un dépôt, qui l'attache comme contexte.
3. Choisissez si vous le souhaitez le modèle et l'effort. Les deux prennent par défaut le profil du fournisseur et s'appliquent au message suivant.
4. Vérifiez chaque commande que le chat retient en attente d'approbation. Le chat affiche la commande complète, et une approbation exécute cette commande une seule fois. Certaines approbations demandent une validation par clé d'accès (passkey). L'Autorisation à risque ne couvre pas les commandes que l'IA propose ([Approbations](/fr/docs/config-storage#approvals)).

L'IA peut se tromper. Elle demande avant certaines étapes, et d'autres étapes peuvent s'exécuter sans question : elle lit des journaux et des fichiers, prend des instantanés de sauvegarde, crée des forks et effectue dans un fork des modifications qui peuvent être annulées. Une commande shell autorisée dans un fork peut y supprimer des fichiers. Ayez une sauvegarde testée avant de commencer.

Un message modifié conserve la version précédente, et les flèches de version permettent de passer d'une branche à l'autre. Les conversations sont listées par utilisation récente et peuvent être épinglées, rouvertes et supprimées. L'ouverture d'une conversation enregistrée exige que la configuration soit déverrouillée. Des compteurs de tokens à côté d'une réponse indiquent les tokens d'entrée et de sortie, et une pastille de crédits affiche le solde lorsque Rediacc AI est le fournisseur.

## Commandes dans la zone de texte

La zone de texte du chat accepte les commandes aussi bien que les mots. Une commande s'exécute directement, et aucun modèle n'est sollicité. Cela fonctionne aussi là où aucun fournisseur d'IA n'est configuré.

1. Saisissez `rdc` et une espace. La zone devient une ligne de commande avec des suggestions. Ou saisissez `/` pour ouvrir un menu de ce que le chat sait faire, comme les commandes, les recettes, les tâches, un nouveau chat et l'aide. En continuant à saisir, on trouve aussi la commande correspondante.
2. Appuyez sur Entrée pour exécuter la ligne. Une commande qui nécessite une approbation demande d'abord, comme partout dans la console. Une ligne à laquelle il manque quelque chose ne s'exécute pas, et **Remplir via un formulaire** ouvre son formulaire sur place.
3. Collez plusieurs lignes commençant chacune par `rdc` pour obtenir une liste. Elle montre chaque étape et ce qui la bloque avant que la première s'exécute, et la première qui échoue arrête les suivantes.
4. Appuyez sur la flèche vers le haut dans la zone vide pour rappeler la dernière commande.

Une commande connue sans `rdc` est seulement proposée comme commande. Entrée l'envoie à l'assistant sous forme de mots. **Demander plutôt à l'assistant** fait de même avec une ligne qui commence par `rdc`.

**L'assistant lit-il ces commandes ?** Avec le message suivant, oui : la commande et jusqu'à 4 000 caractères de sa sortie sont envoyés au fournisseur d'IA. Chaque commande le signale, et une pression suffit pour la cacher à l'assistant. **Cacher mes commandes à l'assistant**, dans le menu des réglages du chat, le fait pour toutes les commandes d'une personne. Les propriétaires et les administrateurs peuvent le faire pour tous les membres sur la page des fournisseurs d'IA.

Les commandes exécutées alors qu'aucune conversation n'est ouverte figurent sous **Mes commandes**. L'assistant ne les lit jamais.

**Qu'est-ce qui est en cours ?** Tant qu'une commande s'exécute, a échoué sans que cet échec ait été vu, ou attend une réponse, un petit repère à côté du bouton d'envoi le signale. Une pression sur ce repère, ou `/runs` dans la zone vide, ouvre au-dessus de la zone une courte liste d'où s'ouvre chaque tâche. Sur les autres pages, le repère se trouve à côté du bouton de l'assistant. Toutes les tâches des 30 derniers jours se trouvent sous [Tâches](/fr/docs/portal-runs).

## Les réglages du portail dans la conversation

La conversation peut aider pour le portail lui-même. Elle répond avec des boutons et des cartes que la page dessine, et rien ne s'ouvre ni ne change avant un clic.

1. **Trouver un réglage.** Demandez où se trouve un réglage, par exemple « Où ajouter un membre ? ». La réponse comporte un bouton **Montrez-moi** qui ouvre la page et encadre le réglage un instant. Quand un rôle ne peut pas ouvrir une page, la conversation dit qui le peut.
2. **Obtenir des conseils de sécurité.** Demandez « Qu'est-ce qui renforcerait notre sécurité ? ». Les propriétaires et les administrateurs voient au plus trois points ouverts de la [liste de contrôle de sécurité](/fr/docs/organization-security), chacun avec un bouton vers sa page. C'est le navigateur qui établit cette liste, et l'IA ne la voit pas.
3. **Modifier un réglage personnel.** Demandez une autre langue du portail, une apparence sombre ou claire, ou l'activation ou la désactivation des notifications en fenêtres contextuelles. Une carte montre l'ancienne et la nouvelle valeur. **Modifier** l'applique, et **Annuler** rétablit l'ancienne valeur.
4. **Rendre une règle plus stricte.** Les propriétaires et les administrateurs peuvent exiger l'authentification à deux facteurs pour tout le monde, ou fixer une durée d'inactivité plus courte. La carte dit d'abord qui la règle concerne, et chaque modification demande une clé d'accès. Une règle ne s'assouplit que sur sa propre page.

La conversation ne modifie ni les membres, ni les rôles, ni les offres, ni les paiements, ni les mots de passe, ni le coffre. Elle indique la page où une personne le fait. Ne saisissez pas de mots de passe, de clés ou de codes de récupération dans la conversation, car celle-ci est enregistrée.

## Fournisseurs d'IA

La liste à l'adresse **/account/console/ai-providers** détermine quels modèles l'assistant peut utiliser. Un fournisseur est un profil : un préréglage (comme Anthropic ou un point de terminaison personnalisé), une URL de base, un modèle, une taille de sortie maximale et un effort par défaut facultatif. Les clés sont écrites dans la configuration chiffrée, et le serveur de comptes ne les stocke que sous forme chiffrée. Pour le chat IA, le service de commandes hébergé n'ouvre que la clé du fournisseur en cours d'utilisation, dans sa mémoire vive ([ce qu'il ouvre, et pendant combien de temps](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Avec un service de commandes auto-hébergé, Rediacc ne peut pas les ouvrir.

1. Sélectionnez **Ajouter un fournisseur**, renseignez le profil et enregistrez. Modifier change un profil existant, et une clé laissée vide conserve la clé stockée.
2. Sélectionnez **Tester**. Un véritable appel doit utiliser un outil de test et répondre. Le résultat indique la réussite ou l'échec avec un motif, le statut HTTP, la latence et les capacités observées (diffusion en continu, outils).
3. Sélectionnez **Définir par défaut** pour choisir le profil avec lequel l'assistant démarre. **Supprimer** le retire de la configuration.

Les fournisseurs sont rattachés à une configuration. Les fournisseurs de l'organisation s'appliquent à chaque équipe qui n'a pas le sien, et les fournisseurs d'équipe sont prioritaires pour cette équipe. Les propriétaires et les administrateurs gèrent les fournisseurs de l'organisation, et les administrateurs d'équipe ceux de leur équipe. Le bloc de politique des modèles, sur la même page, restreint les modèles que les membres peuvent utiliser.

Avec chaque message, l'assistant envoie au modèle la langue du portail et le rôle de la personne qui écrit. Un propriétaire ou un administrateur peut activer l'envoi aussi du nom de cette personne, des noms de ses équipes et du nom de l'organisation. C'est désactivé au départ. Il faut une clé d'accès pour l'activer. Les adresses e-mail ne sont pas ajoutées. Le modèle peut répéter ces informations dans une réponse, et les réponses sont enregistrées avec la conversation.

## Rediacc AI

Rediacc AI est prévu pour l'offre Enterprise et n'est pas encore disponible. Avec lui, une organisation n'a pas besoin de sa propre clé de fournisseur. Rediacc choisit le modèle, et les requêtes sont payées avec des crédits. Ce service sera proposé avec l'offre Enterprise, dans les pays que le fournisseur du modèle autorise.

1. Lorsqu'il sera disponible, un propriétaire ou un administrateur ouvre **/account/ai-credits** et accepte le texte sur Rediacc AI pour l'organisation. Les membres peuvent lire le texte.
2. Le consentement peut être retiré sur la même page ou par e-mail à [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI s'arrête alors pour l'organisation.

Anthropic Ireland, Limited répond à la conversation, et Cloudflare, Inc. la transmet. Ce sont des sous-traitants ultérieurs de Rediacc, et l'[Accord de traitement des données](/fr/data-processing-agreement) les nomme. Les secrets connus sont masqués auparavant ; les secrets inconnus et les données personnelles ne le sont pas. Les secrets de moins de six caractères ne sont pas toujours masqués. N'utilisez pas Rediacc AI avec des catégories particulières de données personnelles (par exemple des données de santé) ou des informations couvertes par le secret professionnel. La [Politique de confidentialité](/fr/privacy-policy) indique combien de temps le texte et les enregistrements sont conservés.

## Utilisation de l'IA et crédits

La page **/account/ai-credits**, affichée comme onglet IA des paramètres du compte, indique l'utilisation des modèles et le solde de crédits de Rediacc AI.

1. Choisissez une période. Elle définit la fenêtre de chaque tableau.
2. Consultez l'utilisation par jour, par modèle et par membre : appels, appels en échec, et tokens d'entrée, de sortie et en cache. Les propriétaires et les administrateurs voient tous les membres, et les membres ne voient que leur propre utilisation.
3. Sélectionnez **Exporter en CSV** pour télécharger la période.

Pour les forfaits qui incluent Rediacc AI, les lots de crédits indiquent ce qui a été accordé, l'expiration de chacun et son état (actif, expiré ou remboursé). Un solde bas est signalé, et les crédits sont ajoutés par le support. La page l'indique lorsque Rediacc AI est désactivée pour l'organisation ou suspendue pour tout le monde. L'utilisation avec les clés de fournisseur propres à l'organisation apparaît aussi ici.

## Voir aussi

- [Opérations agentiques](/fr/docs/agentic-operations)
- [Console web](/fr/docs/web-console)
- [Stockage de configuration](/fr/docs/config-storage)
