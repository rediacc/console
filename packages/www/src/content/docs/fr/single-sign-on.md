---
title: "Authentification unique et comptes liés"
description: "Se connecter avec Google, GitHub, Microsoft ou GitLab, via le fournisseur OpenID Connect propre à une organisation, ou via SAML ou LDAP sur un serveur auto-hébergé. Traite aussi des comptes liés et du rattachement des sessions à une organisation."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: fr
sourceHash: "df304669e9657c77"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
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

Une adresse sans compte en crée un là où l'inscription est ouverte, avec l'adresse marquée comme prouvée. Aucun compte n'est créé depuis un [pays fermé](/fr/docs/installation#closed-countries). Dans un pays où un compte est réservé à un usage professionnel, une connexion sociale ne crée aucun compte : la première inscription demande une adresse e-mail et une confirmation de l'usage professionnel. Sur une instance en mode entreprise, l'inscription est fermée et la connexion sociale reste désactivée jusqu'à ce que le propriétaire l'active.

**Paramètres** liste les comptes liés. Délier un compte met fin à toutes les sessions ouvertes via ce fournisseur. Le seul moyen d'accès restant ne peut pas être délié : il faut d'abord ajouter un mot de passe ou un autre fournisseur.

## Le verrou des identifiants

Une session ouverte avec un compte social n'est pas une session d'identifiants. Une demande visant à changer le mot de passe, enregistrer une passkey, configurer ou désactiver l'authentification à deux facteurs, changer l'adresse e-mail, toucher aux éléments de récupération ou délier un compte est refusée avec 403 `LOCAL_FACTOR_REQUIRED` tant que la session n'a pas prouvé un facteur local. Un code d'authentificateur tout frais ou une vérification de passkey sur la même session lève le verrou pendant 10 minutes. Un lien magique ou un mot de passe ne compte pas, et la preuve d'une autre session n'ouvre rien.

Les sessions sociales prennent aussi fin 12 heures après la connexion, quelle que soit l'activité.

## Sessions rattachées à une organisation

Chaque session appartient à une organisation, choisie à la connexion. Avec plusieurs organisations et aucune nommée, la session se rattache à la dernière utilisée.

- Une requête qui désigne une autre organisation reçoit 403 `ORG_SESSION_MISMATCH`, et le portail verrouille tout coffre de configuration déverrouillé.
- Choisir une autre organisation dans le menu de l'espace de travail du portail ouvre une nouvelle session rattachée à la cible et termine l'ancienne. Une session ouverte avec un compte social peut changer de la même façon. Une session issue de l'authentification unique d'une organisation ne peut pas changer, et une organisation qui exige sa propre connexion répond 403 `SSO_REQUIRED` avec son URL de connexion.
- Une session révoquée par le serveur reçoit 401 `SESSION_REBIND`. Les sessions créées avant ce rattachement se reconnectent une fois.

La CLI transforme ces réponses en messages clairs. Ensuite, `rdc auth login` reconnecte, ou l'URL de connexion du message est utilisée, puis la commande est répétée.

## Authentification unique d'une organisation

Sur le cloud Rediacc, une organisation peut connecter ses collaborateurs via son propre fournisseur OpenID Connect. L'authentification unique fait partie des forfaits à partir de Professional.

1. Un propriétaire ou un admin ouvre **Authentification unique** dans le portail et saisit l'émetteur, l'ID client et le secret client du fournisseur.
2. Le nom de l'URL de connexion, sur la même page, définit l'adresse à laquelle on se connecte, `/account/login/<name>`.

La page vérifie aussi les domaines de l'organisation au moyen d'un enregistrement TXT. SCIM, sur les forfaits à partir de Business, permet au fournisseur d'identité d'ajouter et de supprimer des membres. Ses jetons se créent via l'API, car le portail n'a pas encore de page pour eux.

## SAML et LDAP sur un serveur auto-hébergé

Un [serveur auto-hébergé](/fr/docs/on-premise) peut connecter les personnes via le fournisseur SAML ou l'annuaire LDAP propre à l'entreprise. Le cloud Rediacc ne propose ni l'un ni l'autre, et un serveur auto-hébergé ne propose pas de connexion sociale. L'authentification unique fait partie des forfaits à partir de Professional.

Le serveur lit les réglages des deux dans ses variables d'environnement. Si seule une partie des variables requises est définie, le serveur ne démarre pas, et le journal indique ce qui manque. Le fichier compose de `rdc server install` ne transmet pas ces variables, chaque variable utilisée est donc ajoutée à la liste `environment` de son service `web`.

**SAML** nécessite `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` et `PUBLIC_SITE_URL`. La page de connexion affiche alors un bouton qui mène au fournisseur. Le fournisseur est configuré avec ces valeurs :

| Réglage chez le fournisseur | Valeur |
|---|---|
| ID d'entité (audience) | `https://<server>/account/api/v1/auth/saml` |
| Adresse de réponse (URL ACS) | `https://<server>/account/api/v1/auth/saml/acs` |
| Signature | L'assertion est signée, pas seulement la réponse |
| Name ID | Persistant. Une adresse e-mail ou un ID transitoire est refusé. |
| Attribut | L'adresse e-mail, sous `email` ou `mail` |

**LDAP** nécessite `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` et `LDAP_BASE_DN`. La connexion est toujours chiffrée : `ldaps://`, ou `ldap://` avec `LDAP_START_TLS=true`. `LDAP_CA_CERT` désigne une autorité de certification privée, et `LDAP_USER_FILTER` remplace le filtre de recherche. Il doit contenir `{username}`, sinon le serveur ne démarre pas. La connexion est une requête, `POST /account/api/v1/auth/ldap/login` avec `username` et `password`. La page de connexion n'a pas de formulaire pour cela.

Les règles sont les mêmes pour les deux :

- Seuls les membres de l'organisation du serveur se connectent, une nouvelle personne est donc d'abord invitée.
- La première connexion associe l'adresse e-mail provenant du fournisseur ou de l'annuaire à un membre. Les personnes ne doivent pas pouvoir y modifier elles-mêmes cette adresse.
- Les connexions suivantes s'appuient sur l'ID permanent, un nouveau nom ou une nouvelle adresse e-mail ne change donc rien.
- La session se termine 12 heures après la connexion, et [le verrou des identifiants](/fr/docs/single-sign-on#the-credential-lock) s'applique.

## Les identités appartiennent à un seul serveur

Un serveur auto-hébergé se donne un ID à sa première connexion SAML ou LDAP, et chaque identité qui y est liée le porte. Une identité du cloud Rediacc ne connecte jamais personne sur un serveur auto-hébergé, et inversement, même lorsque les deux utilisent le même fournisseur d'identité. Une personne qui utilise les deux a deux comptes distincts.
