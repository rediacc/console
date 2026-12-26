---
title: Sécurité du compte et API
description: Méthodes de connexion, tokens d'API, sessions, modèle de permissions et authentification de la CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: fr
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Sécurité du compte et API

Rediacc authentifie les personnes dans le portail, ainsi que les scripts et les agents par des tokens d'API, et la CLI par un flux de code d'appareil. Trois couches de permissions déterminent ce que chacun peut faire.

## Méthodes de connexion

![Flux d'authentification](/img/account-auth-flow.svg)

- **Mot de passe.** Adresse e-mail et mot de passe.
- **Lien magique.** Un lien de connexion sans mot de passe envoyé par e-mail, valable 15 minutes.
- **Authentification à deux facteurs.** Une application d'authentification (TOTP) avec des codes de secours. Lorsque la 2FA est activée, la connexion exige le mot de passe ou le lien magique, plus un code à 6 chiffres.
- **Comptes liés.** Un compte Google, GitHub, Microsoft ou GitLab lié dans **Paramètres** permet de se connecter sans mot de passe. Une session ouverte ainsi doit prouver un facteur local, comme un code de l'application d'authentification, avant de modifier des identifiants. Voir [Authentification unique et comptes liés](/fr/docs/single-sign-on).

Gérez le profil, le mot de passe et la 2FA dans [Activité, sessions et paramètres](/fr/docs/account-security-activity).

Une fois que la configuration de la 2FA a affiché les codes de secours, le bouton `J'ai enregistré mes codes` note qu'ils sont conservés. Le bouton **Confirmer les codes de secours** des paramètres du compte fait la même chose plus tard. Régénérer les codes efface la confirmation, et la ligne Les codes de secours sont enregistrés de la liste de contrôle de sécurité la suit. Les propriétaires et les admins d'une organisation voient l'état à deux facteurs des membres dans [Sécurité de l'organisation](/fr/docs/organization-security).

## Tokens d'API

Les tokens d'API authentifient les opérations de machine à machine, comme l'activation de licence et les vérifications d'état.

![Cycle de vie d'un token d'API](/img/account-api-token-lifecycle.svg)

1. Ouvrez **Jetons** dans le portail et sélectionnez **+ Créer un jeton**.
2. Choisissez les portées et, si vous le souhaitez, une équipe.
3. Copiez le token. La valeur n'est affichée qu'une seule fois.

Un token est lié à l'adresse IP de sa première requête, peut être restreint à une équipe et est révoqué lorsque son créateur quitte l'organisation.

### Lorsque l'adresse IP change

Un token est refusé depuis toute adresse autre que la sienne, par exemple après l'attribution d'une nouvelle adresse par un fournisseur d'accès.

- **Terminal interactif avec 2FA activée.** La CLI demande le code à 6 chiffres, déplace le token vers la nouvelle adresse et relance la commande. Les codes de secours ne sont pas acceptés pour un déplacement.
- **Scripts et CI.** La commande échoue et propose deux solutions : exécuter une fois une commande `rdc` quelconque dans un terminal interactif, par exemple `rdc auth status`, puis saisir le code, ou exécuter `rdc auth login`.
- **2FA désactivée.** Le token ne peut pas être déplacé. `rdc auth login` en émet un nouveau.
- **Codes erronés.** 5 codes erronés en 15 minutes verrouillent le déplacement, d'abord pendant 5 minutes, puis deux fois plus longtemps à chaque verrouillage, jusqu'à 1 heure. Après 4 verrouillages, le token ne peut plus être déplacé avant le prochain `rdc auth login`.

Chaque déplacement apparaît dans le journal d'activité du portail avec l'ancienne et la nouvelle adresse.

## Se connecter à la CLI

```bash
rdc auth login
```

La commande affiche un code et une adresse comme `/account/authorize`. L'approbation du code dans un navigateur termine la connexion, ce qui fonctionne aussi sur les machines sans écran. Pour l'automatisation, transmettez un token avec `rdc auth login --token -` ou définissez `REDIACC_TOKEN`.

Le [stockage de configuration](/fr/docs/config-storage) utilise une approbation distincte, liée au compte connecté et qui expire après 10 minutes. Le [modèle de sécurité](/fr/docs/security-model) explique qui peut voir quoi.

## Sessions

| Session | Durée de vie | Renouvellement |
|---|---|---|
| Accès | 15 minutes | Automatique via la session d'actualisation |
| Actualisation | 7 jours | Renouvelée à chaque utilisation |
| Élevée | 10 minutes | Exige une nouvelle authentification |

Les sessions élevées protègent les actions sensibles : changement de mot de passe et d'e-mail, configuration de la 2FA, transferts de propriété et actions d'administration destructrices.

## Couches de permissions

![Flux des permissions](/img/account-permission-flow.svg)

1. **Rôle système.** Accès à l'administration du système.
2. **Rôle d'organisation.** Propriétaire, administrateur ou membre.
3. **Rôle d'équipe.** Administrateur d'équipe ou membre. Les propriétaires et administrateurs de l'organisation ne sont pas soumis aux contrôles d'équipe.

Une requête vers une ressource d'équipe doit passer toutes les couches qui s'appliquent.

## Agents IA

`rdc` classe chaque invocation comme humaine ou comme agent à partir des signaux d'environnement et de la filiation des processus. Les agents reçoivent un jeu de permissions réduit, et chaque décision est écrite dans le journal d'audit local de la CLI, un fichier sur la machine où `rdc` s'exécute. Vérifiez le journal avec `rdc config audit verify`. La matrice complète se trouve dans [Sécurité et garde-fous des agents IA](/fr/docs/ai-agents-safety).

## Voir aussi

- [Gestion des comptes](/fr/docs/account-management)
- [Activité, sessions et paramètres](/fr/docs/account-security-activity)
- [Authentification unique et comptes liés](/fr/docs/single-sign-on)
- [Modèle de sécurité](/fr/docs/security-model)
- [Canaux de publication](/fr/docs/release-channels)
