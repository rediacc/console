---
title: Sécurité du compte et API
description: Authentification, tokens API, gestion des sessions et modèle de permissions.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: fr
sourceHash: "50cebe3f30df6018"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

### Authentification

Rediacc prend en charge plusieurs méthodes d'authentification :

![Auth Flow](/img/account-auth-flow.svg)

- **Mot de passe** : Connexion traditionnelle avec e-mail et mot de passe
- **Magic Link** : Connexion sans mot de passe via un lien envoyé par e-mail (expire après 15 minutes)
- **Authentification à deux facteurs (2FA)** : Basée sur TOTP avec codes de secours

Lorsque la 2FA est activée, la connexion nécessite à la fois votre mot de passe (ou magic link) et un code TOTP à 6 chiffres.

### Tokens API

Les tokens API authentifient les opérations de machine à machine (activation de licence CLI, vérifications d'état).

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

**Portées :**
- `license:read` -- Consulter l'état de l'abonnement et de la licence
- `license:activate` -- Activer des machines et émettre des licences de dépôt
- `subscription:read` -- Lire les détails de l'abonnement

**Fonctionnalités de sécurité :**
- Liaison IP : un token ne vaut que pour l'adresse IP de sa première requête ; une nouvelle adresse demande une vérification TOTP ou une nouvelle connexion (voir ci-dessous)
- Portée par équipe : les tokens peuvent être restreints à une équipe spécifique
- Révocation automatique : les tokens sont révoqués lorsque le créateur est supprimé de l'organisation

Créer un token :
```bash
# Via le portail : API Tokens > Create
# La valeur du token est affichée une seule fois -- conservez-la en sécurité
```

#### Quand l'adresse IP change

Un token lié à une adresse IP est refusé depuis toute autre adresse, par exemple quand le fournisseur d'accès attribue une nouvelle adresse. La CLI se charge du transfert :

- **Terminal interactif, 2FA activée** : la CLI demande le code à 6 chiffres de l'application d'authentification, transfère le token vers la nouvelle adresse et relance la commande. Les codes de secours ne sont pas acceptés pour un transfert.
- **Scripts et CI (sans terminal)** : la commande échoue et indique les deux solutions : lancer une fois n'importe quelle commande `rdc` dans un terminal interactif (par exemple `rdc auth status`) et saisir le code, ou lancer `rdc auth login`.
- **2FA désactivée** : le token ne peut pas être transféré. `rdc auth login` en émet un nouveau et, avec la 2FA activée, le prochain transfert ne demande qu'un code.
- **Codes erronés** : 5 codes erronés en 15 minutes bloquent le transfert, d'abord pendant 5 minutes, puis deux fois plus longtemps à chaque fois, jusqu'à 1 heure. Après 4 blocages, le transfert est désactivé pour ce token jusqu'au prochain `rdc auth login`.
- **Les tokens d'executor** avec une liaison IP `unbound` ou `cloudflare` ne sont pas concernés.

Chaque transfert apparaît dans le journal d'activité du portail, avec l'ancienne et la nouvelle adresse.

### Flux de code d'appareil

La CLI peut s'authentifier sur les machines sans écran en utilisant le flux de code d'appareil :

![Device Code Flow](/img/account-device-code-flow.svg)

```bash
rdc auth login
# Affiche : Entrez le code XXXX-XXXX-XX sur https://www.rediacc.com/account/authorize
# Après approbation, la CLI reçoit automatiquement les identifiants
```

Le rattachement d'une configuration à [Config Storage](/fr/docs/config-storage) passe par une demande distincte, qui transite elle aussi par le serveur de compte. Elle est liée au compte avec lequel le CLI est connecté, le lien garde ses secrets après le `#` pour qu'ils restent hors des journaux du serveur, et l'utilisateur saisit sur la page d'approbation un code d'appairage affiché dans le terminal. La demande expire au bout de 10 minutes.

### Config Storage

Pour une configuration chiffrée et synchronisée avec le serveur, consultez [Config Storage](/fr/docs/config-storage) pour le guide complet. Config storage utilise :
- Une clé d'organisation que le serveur ne détient jamais et avec laquelle il ne déchiffre donc aucune configuration
- Des clés de déverrouillage (passkeys avec PRF et un code de récupération) qui ouvrent la configuration, et des clés d'approbation (n'importe quelle passkey) qui approuvent les commandes dangereuses
- Tokens rotatifs avec rotation par requête

La page [Modèle de sécurité](/fr/docs/security-model) précise qui peut voir quoi, comment les clés sont cloisonnées, comment les commandes sont approuvées et ce qui est récupérable.

### Sécurité des sessions

| Type de token | Durée de vie | Stockage | Rafraîchissement |
|---------------|-------------|----------|------------------|
| Access Token (JWT) | 15 minutes | Cookie HttpOnly | Automatique via refresh token |
| Refresh Token | 7 jours | Cookie HttpOnly | Rotation à chaque utilisation |
| Session élevée | 10 minutes | Côté serveur | Déclenché par réauthentification |

Les sessions élevées sont requises pour les opérations sensibles : changements de mot de passe, changements d'e-mail, configuration 2FA, transferts de propriété et actions administratives destructives.

### Modèle de permissions

Rediacc utilise trois couches de permissions indépendantes :

![Permission Flow](/img/account-permission-flow.svg)

**Couche 1 : Rôle système** -- Détermine l'accès aux endpoints d'administration système.

**Couche 2 : Rôle d'organisation** -- Contrôle ce qu'un utilisateur peut faire au sein de son organisation (owner, admin, member).

**Couche 3 : Rôle d'équipe** -- Limite l'accès aux ressources spécifiques de l'équipe (team_admin, member). Les propriétaires et administrateurs de l'organisation contournent les vérifications de rôle d'équipe.

Chaque requête API passe par toutes les couches applicables en séquence. Une requête vers un endpoint de portée équipe doit satisfaire l'authentification de session, l'appartenance à l'organisation et l'accès à l'équipe.

### Canaux de mise à jour

La CLI prend en charge deux canaux de publication :
- **edge** (par défaut) : Dernières fonctionnalités, mis à jour à chaque publication
- **stable** : Promu depuis edge après une période de stabilisation de 7 jours ; choisissez ce canal pour une cadence de mise à jour conservatrice

```bash
rdc update --channel stable    # Passer à stable
rdc update --channel edge      # Revenir à edge
rdc update --status            # Afficher le canal actuel
```

### Posture de sécurité CLI pour les agents IA

Les agents de codage qui invoquent `rdc` constituent une vraie surface d'attaque, et nous les traitons donc comme un principal distinct. Chaque invocation de `rdc` est classée au démarrage comme **humaine** ou **agent** sur la base de signaux d'environnement (CLAUDECODE, GEMINI_CLI, COPILOT_CLI, CURSOR_TRACE_ID, REDIACC_AGENT) et d'un parcours de l'arborescence `/proc` sous Linux. La détection est au mieux-effort. Un wrapper déterminé peut usurper les variables d'environnement, d'où l'importance du parcours de l'arborescence. Les agents bénéficient d'un ensemble de permissions réduit : les mutations de configuration sensibles nécessitent la barrière de connaissance (`--current <ancienne-valeur>`), `rdc config edit` (interactif, `--apply`, `--reveal`) est refusé sans aucune dérogation, et `--reveal` sur toute commande d'affichage est bloqué. Un agent n'agit que là où une adhésion explicite de l'humain et le plafond de politique l'autorisent tous deux ([Sécurité des agents IA](/fr/docs/ai-agents-safety)). Chaque décision (autoriser, refuser ou accorder `--reveal`) écrit une ligne JSONL chaînée par hachage dans `~/.config/rediacc/audit.log.jsonl`. Exécutez `rdc config audit verify` pour vérifier l'intégrité de la chaîne.

Voir [Sûreté et garde-fous des agents IA](/fr/docs/ai-agents-safety) pour la matrice complète de ce que les agents peuvent et ne peuvent pas faire, des exemples de la barrière de connaissance et la mécanique de dérogation de portée.

### Activité et sessions

La page Activité, à l'adresse **/account/activity**, indique qui a fait quoi sur le compte et d'où. Elle liste les sessions ouvertes avec leur adresse IP et leur appareil, chacune avec un bouton **Révoquer**, ainsi que **Révoquer les autres sessions** pour toutes sauf la session en cours. Sous les sessions se trouve l'historique des événements, avec le filtre par type, la source et l'acteur de chaque événement, et **Voir les détails** pour l'enregistrement complet.

L'historique est personnel ou organisationnel. La vue personnelle n'affiche que les événements du membre. La vue organisation affiche les événements de tous les membres pour les propriétaires et les administrateurs, et un sélecteur de portée la restreint à l'équipe en cours ou à toutes les équipes.

### Paramètres du compte

L'onglet Compte de la boîte de dialogue des paramètres, à l'adresse **/account/settings**, contient les informations de connexion propres au membre. Un résumé de sécurité indique le nombre de sessions actives et le dernier événement de sécurité, avec un lien vers Activité. La page couvre ensuite :

- **Profil.** Le nom de l'entreprise et l'e-mail du compte, les changements d'e-mail étant vérifiés par message.
- **Nom d'affichage.** Un changement est soumis avec un motif et prend effet une fois approuvé par un administrateur. Une demande en attente ou rejetée s'affiche avec sa note.
- **Mot de passe.** Changer le mot de passe actuel, ou en définir un sur un compte qui se connecte uniquement par lien magique.
- **Authentification à deux facteurs.** Activer une application d'authentification, ou la désactiver en confirmant un code de vérification.
- **Rapports de retour.** Indique si les rapports d'échec envoyés depuis la CLI sont partagés avec les administrateurs de l'organisation, et si la console propose d'envoyer un rapport de bogue lorsqu'un problème de Rediacc provoque un échec.
