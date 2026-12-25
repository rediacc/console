---
title: "Authentification unique et comptes liés"
description: "Se connecter avec Google, GitHub, Microsoft ou GitLab, lier ces comptes à un seul compte Rediacc, et comment les sessions restent rattachées à une organisation."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: fr
sourceHash: "8e3fac202dd4dc98"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Authentification unique et comptes liés

La connexion sociale permet d'accéder au portail avec un compte Google, GitHub, Microsoft ou GitLab existant. Elle est disponible sur tous les forfaits. Un fournisseur n'apparaît sur la page de connexion que si le serveur l'a configuré.

## Connexion sociale

1. Choisir **Continuer avec** un fournisseur sur la page de connexion.
2. Le fournisseur demande le consentement, puis renvoie vers Rediacc.
3. Une courte page de confirmation à l'adresse **/account/sso/continue** termine la connexion.

Chaque fournisseur doit garantir l'adresse e-mail, et un compte qui ne le peut pas est refusé :

- **Google.** L'adresse e-mail doit être vérifiée.
- **GitHub.** Le compte doit avoir une adresse principale vérifiée et au moins 7 jours d'ancienneté.
- **Microsoft.** Les comptes personnels et professionnels sont acceptés. Un compte est identifié par son tenant et son identifiant d'objet, si bien qu'une même personne dans deux tenants compte pour deux comptes.
- **GitLab.** L'adresse e-mail doit être confirmée sur gitlab.com.

Un compte est identifié par l'identifiant stable du fournisseur, jamais par son adresse e-mail. Changer d'adresse chez le fournisseur ne change donc pas le compte Rediacc qui s'ouvre.

## Lier un compte existant

Quand l'adresse e-mail du fournisseur correspond à un compte Rediacc existant, rien n'est lié automatiquement. La liaison n'aboutit qu'après l'une de ces étapes :

- Le navigateur détient déjà une session de ce compte.
- Un code à 6 chiffres envoyé à l'adresse e-mail du compte est saisi.

Une adresse sans compte en crée un là où l'inscription est ouverte, avec l'adresse marquée comme prouvée. Aucun compte n'est créé depuis un [pays fermé](/fr/docs/installation#pays-fermés). Dans un pays où un compte est réservé à un usage professionnel, une connexion sociale ne crée aucun compte : la première inscription demande une adresse e-mail et une confirmation de l'usage professionnel. Sur une instance en mode entreprise, l'inscription est fermée et la connexion sociale reste désactivée jusqu'à ce que le propriétaire l'active.

**Paramètres** liste les comptes liés. Délier un compte met fin à toutes les sessions ouvertes via ce fournisseur. Le seul moyen d'accès restant ne peut pas être délié : il faut d'abord ajouter un mot de passe ou un autre fournisseur.

## Le verrou des identifiants

Une session ouverte avec un compte social n'est pas une session d'identifiants. Une demande visant à changer le mot de passe, enregistrer une passkey, configurer ou désactiver l'authentification à deux facteurs, changer l'adresse e-mail, toucher aux éléments de récupération ou délier un compte est refusée avec 403 `LOCAL_FACTOR_REQUIRED` tant que la session n'a pas prouvé un facteur local. Un code d'authentificateur tout frais ou une vérification de passkey sur la même session lève le verrou pendant 10 minutes. Un lien magique ou un mot de passe ne compte pas, et la preuve d'une autre session n'ouvre rien.

Les sessions sociales prennent aussi fin 12 heures après la connexion, quelle que soit l'activité.

## Sessions rattachées à une organisation

Chaque session appartient à une organisation, choisie à la connexion. Avec plusieurs organisations et aucune nommée, la session se rattache à la dernière utilisée.

- Une requête qui désigne une autre organisation reçoit 403 `ORG_SESSION_MISMATCH`, et le portail verrouille tout coffre de configuration déverrouillé.
- Choisir une autre organisation dans le menu de l'espace de travail du portail ouvre une nouvelle session rattachée à la cible et termine l'ancienne. Une session sociale ne peut pas changer, et une organisation qui exige sa propre connexion répond 403 `SSO_REQUIRED` avec son URL de connexion.
- Une session révoquée par le serveur reçoit 401 `SESSION_REBIND`. Les sessions créées avant ce rattachement se reconnectent une fois.

La CLI transforme ces réponses en messages clairs. Ensuite, `rdc auth login` reconnecte, ou l'URL de connexion du message est utilisée, puis la commande est répétée.
