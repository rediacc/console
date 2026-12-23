---
title: Activité, sessions et paramètres
description: Consultez les sessions de connexion et les événements du compte, et gérez le profil, le mot de passe et l'authentification à deux facteurs.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: fr
sourceHash: "a1e959b856813f14"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Activité, sessions et paramètres

Deux pages du portail couvrent la sécurité personnelle : Activité indique qui a fait quoi et d'où, et les paramètres du compte rassemblent les informations de connexion.

## Activité et sessions

La page Activité, à l'adresse **/account/activity**, liste chaque session ouverte avec son adresse IP et son appareil.

- **Révoquer** met fin à une session.
- **Révoquer les autres sessions** met fin à toutes les sessions sauf la session courante.

Sous les sessions figure l'historique des événements, avec un filtre par type, la source et l'auteur de chaque événement, et **Voir les détails** pour afficher l'enregistrement complet.

L'historique a deux portées. La portée personnelle n'affiche que les événements du membre. La portée organisation affiche les événements de tous les membres aux propriétaires et aux administrateurs, et un sélecteur la restreint à l'équipe courante ou l'étend à toutes les équipes.

`rdc` ajoute à cet historique ses commandes sur les machines. Un tel événement contient les noms de la machine et de l'application, la commande, son résultat et, après un échec, un texte d'erreur. Il est conservé trois mois. Sur [un serveur de comptes en propre](/fr/docs/on-premise), ils sont conservés aussi longtemps que ses autres événements.

## Paramètres du compte

L'onglet Compte de la boîte de dialogue des paramètres, à l'adresse **/account/settings**, rassemble les informations de connexion. Un récapitulatif de sécurité indique le nombre de sessions actives et le dernier événement de sécurité, avec un lien vers Activité.

- **Profil.** Le nom de l'entreprise et l'e-mail du compte. Un changement d'e-mail est vérifié par message.
- **Nom d'affichage.** Une modification est soumise avec un motif et prend effet dès qu'un administrateur l'approuve. Une demande en attente ou rejetée affiche sa note.
- **Mot de passe.** Changez le mot de passe actuel, ou définissez-en un sur un compte qui se connecte uniquement par lien magique.
- **Authentification à deux facteurs.** Activez une application d'authentification, ou désactivez-la en confirmant un code de vérification.
- **Rapports de retour.** Choisissez si les rapports d'échec de la CLI sont partagés avec les administrateurs de l'organisation, et si la console propose d'envoyer un rapport de bogue lorsqu'un problème de Rediacc provoque un échec.

## Voir aussi

- [Sécurité du compte et API](/fr/docs/account-security)
- [Gestion des comptes](/fr/docs/account-management)
