---
title: Avis du portail et notifications par e-mail
description: La page Avis pour les alertes de licence, de sauvegarde et de compte, et la page Notifications qui définit les e-mails envoyés par le portail.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: fr
sourceHash: "bb35d442e0f794b3"
sourceCommit: "0e8161e5b7993fab22099313991f98621e821318"
---

# Avis du portail et notifications par e-mail

Le portail signale les événements à deux endroits. Avis est la liste, dans le portail, des alertes de licence, de sauvegarde et de compte. La page Notifications détermine lesquels de ces événements arrivent aussi par e-mail.

## Avis

La page Avis, à l'adresse **/account/notices**, permet de savoir ce qui demande de l'attention sans attendre un e-mail : une licence proche de sa date limite d'actualisation, une sauvegarde en échec, un certificat sur le point d'expirer. Les avis sont conservés 180 jours. La cloche de l'en-tête du portail affiche le nombre d'avis non lus et ouvre les derniers, et Tout afficher mène à la page complète.

Actions principales :

- **Marquer comme lue** efface l'état non lu d'un avis. **Tout marquer comme lu**, dans la cloche, l'efface pour tous.
- **Ignorer** retire un avis de la liste.
- **Afficher les détails** déploie un avis qui regroupe plusieurs dépôts ou licences. Les noms des dépôts apparaissent une fois le stockage de configuration déverrouillé ; d'ici là, chaque élément affiche les 8 premiers caractères de son GUID.
- **Ouvrir la chronologie** apparaît sur un avis d'anomalie forensique et mène à la chronologie du dépôt concerné.
- **Suivant** remonte plus loin dans l'historique.

Un avis de licence liste chaque licence avec ses dates d'actualisation et d'expiration définitive. `rdc plan status` affiche la commande exacte qui renouvelle chacune. Une licence dont le dépôt n'existe plus se supprime avec `rdc plan retire <guid>` ou avec Ignorer sur la page Plan.

### Fenêtres contextuelles

Un nouvel avis apparaît aussi sous forme de fenêtre contextuelle en bas à droite du portail, dans un seul onglet du navigateur à la fois. Les avis qui existaient avant la première visite dans un navigateur n'apparaissent pas en fenêtre contextuelle.

- **Marquer comme lu** efface l'avis et le compteur de la cloche.
- **Fermer** masque la fenêtre et laisse l'avis non lu.
- Les fenêtres d'information et d'avertissement se masquent au bout de 10 secondes, en pause au survol et au focus. Les fenêtres critiques restent jusqu'à une action.
- Trois au maximum s'affichent en même temps, et un `+N more` ouvre la cloche.

L'interrupteur **Afficher les nouvelles notifications en fenêtres contextuelles**, sous **Dans le portail** sur la page Notifications, désactive les fenêtres contextuelles. La cloche ne change pas.

## Notifications

La page Notifications, à l'adresse **/account/notifications**, permet de choisir les e-mails envoyés par le portail. Les préférences sont propres à chaque membre, et chaque interrupteur s'applique immédiatement.

La page comporte trois groupes :

- **Sécurité.** Les changements de mot de passe, d'e-mail et d'authentification à deux facteurs sont toujours envoyés et portent un badge Obligatoire. Les connexions depuis un nouvel appareil, les approbations d'appareil CLI, la création de tokens API, les verrouillages après échecs de connexion et les sessions révoquées peuvent être désactivés.
- **Organisation et produit.** Invitations acceptées, changements de rôle et d'équipe, rappels d'actualisation et d'expiration des dépôts, rappels de renouvellement de licence, santé des sauvegardes, expiration des certificats, des licences de test et des certificats de délégation, et alertes d'anomalie forensique. Un événement n'est envoyé que si le rôle du membre le rend pertinent.
- **Actualités.** S'abonner ou se désabonner contrôle les nouveautés produit et la newsletter, indépendamment des e-mails de compte ci-dessus.
