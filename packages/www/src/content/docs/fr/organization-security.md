---
title: "Sécurité de l'organisation"
description: "Voir quels membres ont l'authentification à deux facteurs, l'imposer à toute l'organisation et rétablir un membre suspendu."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: fr
sourceHash: "72a446ccf3fef951"
sourceCommit: "f9bb989b1824d9644c153dc6b7509a8920e4c4ed"
---

# Sécurité de l'organisation

La page Sécurité de l'org du portail définit des protections qui s'appliquent à tous les membres d'une organisation. Cette page couvre l'état à deux facteurs des membres, l'obligation à deux facteurs pour toute l'organisation, les limites des sessions du portail, des jetons, des délégations d'agents et des fenêtres sans surveillance, les domaines d'invitation, les e-mails de sécurité obligatoires, les trois niveaux de sécurité, la liste de contrôle, les modifications retenues et l'export de conformité.

## État à deux facteurs des membres

Les propriétaires et les admins voient une colonne 2FA sur la page Membres. Chaque membre affiche TOTP, Passkey ou Aucun, et le filtre Sans 2FA ne liste que les membres qui n'ont ni l'un ni l'autre. Un membre qui n'est ni propriétaire ni admin ne voit pas la colonne, et la requête des membres omet le champ.

Une passkey liée à n'importe quelle identité de config du membre compte comme second facteur, au même titre qu'une application d'authentification.

## Codes de secours

Une fois que la configuration de la 2FA a affiché les codes de secours, le bouton `J'ai enregistré mes codes` note que le membre les a conservés. La confirmation est effacée quand les codes sont régénérés. La ligne Les codes de secours sont enregistrés de la liste de contrôle de sécurité suit cette confirmation. Voir [Sécurité du compte et API](/fr/docs/account-security).

## Imposer la double authentification

Un propriétaire ou un admin active Exiger l'authentification à deux facteurs sur la page Sécurité de l'org, ou le confirme avec une passkey sur une carte dans le [chat de l'assistant](/fr/docs/ai-console#portal-settings-in-the-chat). Le changement demande trois choses :

- La personne qui agit a activé la 2FA. Sans elle, la requête est refusée.
- Une session élevée.
- Un délai de grâce de 1 à 30 jours, 14 par défaut. Modifier le délai plus tard ne déplace pas une échéance en cours.

L'activation fixe l'échéance au moment de l'activation plus le délai de grâce, et la page affiche cette date avant la confirmation. Une organisation qui n'a jamais touché au réglage a l'obligation désactivée.

Chaque changement écrit un événement `org.security.setting_changed` avec l'ancienne et la nouvelle valeur. Activer l'obligation ou raccourcir le délai s'applique immédiatement ; la désactiver ou allonger le délai assouplit l'organisation, si bien que la modification est retenue pour approbation (voir [Modifications retenues](#held-changes)).

## Délai de grâce et suspension

Tant que l'obligation est activée, chaque membre se trouve dans l'un de ces trois états :

| État | Signification |
|---|---|
| Conforme | A TOTP ou une passkey, ou est propriétaire. |
| Délai de grâce | N'a ni l'un ni l'autre, et l'échéance n'est pas passée. |
| Suspendu | N'a ni l'un ni l'autre, et l'échéance est passée. |

Un membre qui rejoint après l'activation de l'obligation reçoit le délai de grâce complet à partir du jour de son arrivée. Les propriétaires ne sont jamais suspendus.

La suspension ne vaut que pour cette organisation. L'appartenance, les équipes et les données sont conservées, et la même personne garde un accès complet dans les organisations qui n'imposent pas la double authentification. Un membre suspendu reçoit `ORG_TWO_FACTOR_REQUIRED` à chaque requête visant l'organisation : pages du portail, configs, jetons d'API et autorisations d'agents. La connexion, les paramètres du compte, la configuration de la 2FA, la liste des organisations, le changement d'organisation et le départ de l'organisation restent disponibles.

Dans le portail, un membre suspendu voit un écran de configuration avec un lien vers les paramètres du compte. Dans la CLI, la commande s'arrête sur une ligne qui nomme l'organisation et l'URL de configuration.

## Mails de rappel

Les membres sans 2FA reçoivent un mail à l'activation de l'obligation, puis 7, 3 et 1 jours avant l'échéance. Avec un délai de grâce de 7 jours ou moins, le mail à l'activation et les rappels qui tomberaient avant celle-ci sont supprimés : le premier mail est celui de la fenêtre où tombe l'activation, soit le rappel à 7 jours pour un délai de 4 à 7 jours, le rappel à 3 jours pour 2 à 3 jours et le rappel à 1 jour pour 1 jour. Un avis de suspension suit l'échéance. Les propriétaires et les admins reçoivent à l'échéance un récapitulatif nommant les membres suspendus. Chaque mail n'est envoyé qu'une fois.

## Rétablir l'accès

Un membre suspendu active TOTP ou ajoute une passkey dans les paramètres du compte. L'accès revient à la requête suivante, sans nouvelle connexion. Les jetons et les autorisations d'agents de ce membre refonctionnent au même instant.

Le propriétaire d'une organisation qui impose la double authentification ne peut pas désactiver la sienne. Il faut d'abord désactiver l'obligation.

Désactiver l'obligation efface l'échéance.

## Limites de session

La carte Limites de session du portail borne la durée d'une session du portail :

- **Délai d'inactivité.** De 15 à 10 080 minutes sans frappe au clavier ni mouvement du pointeur. L'interrogation en arrière-plan d'un onglet ouvert ne compte pas comme activité.
- **Durée de la session.** De 1 à 8 760 heures après la connexion, active ou non.

Les deux limites sont désactivées par défaut, et un champ vide en désactive une. Un membre de plusieurs organisations est soumis à la limite la plus stricte de toutes.

Le portail renouvelle sa session au plus toutes les 15 minutes, et chaque renouvellement vérifie les deux limites. Une session qui dépasse une limite prend fin, la page de connexion en donne la raison (inactivité ou durée) et un événement `auth.session.expired` est écrit. Les connexions de la CLI sont des jetons d'API : c'est donc la limite des jetons ci-dessous qui s'applique à elles.

## Limites des jetons, des délégations et de l'exécution sans surveillance

La carte Limites des jetons, des délégations et de l'exécution sans surveillance fixe la durée maximale de chaque accès dans l'organisation :

| Limite | Plage | Par défaut |
|---|---|---|
| Durée maximale des jetons d'API | 1 à 365 jours | 365 jours |
| Tout jeton d'API doit expirer | activé ou désactivé | désactivé |
| Durée maximale des délégations d'agents | 1 à 30 jours | 30 jours |
| Durée maximale des fenêtres sans surveillance | 0 à 24 heures, 0 les désactive | 24 heures |

Une demande qui dépasse une limite est refusée avec `ORG_TTL_FLOOR`, qui indique le maximum : un jeton d'API trop long, un jeton sans expiration alors que l'expiration est exigée, une délégation d'agent trop longue ou une fenêtre sans surveillance au-delà du maximum. Une nouvelle délégation d'agent dure 7 jours, ou le maximum s'il est plus court. Un maximum de 0 heure refuse toute fenêtre sans surveillance. Un jeton de connexion de la CLI prend fin au plus tard au maximum des jetons d'API.

Abaisser une limite raccourcit aussi ce qui a déjà été émis. Chaque jeton d'API et chaque délégation d'agent plus longs prennent fin au nouveau maximum compté à partir de maintenant, et une fenêtre sans surveillance ouverte prend fin à son début plus le nouveau maximum. Exiger l'expiration donne à chaque jeton qui n'en a pas une fin au maximum compté à partir de maintenant. Rien n'est jamais prolongé.

## Domaines d'invitation

La carte Domaines d'invitation limite qui peut rejoindre l'organisation. Avec une liste définie, une invitation vers une adresse hors liste est refusée, tout comme l'acceptation d'une invitation avec une telle adresse, dans les deux cas avec `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` n'admet que les adresses chez example.com.
- `*.example.com` admet les sous-domaines comme `eu.example.com`, mais ni example.com lui-même ni une imitation comme `example.com.evil.io`.
- La comparaison ignore la casse.

Une liste vide admet tous les domaines, ce qui est le réglage par défaut. Les membres existants hors liste restent membres, et les invitations de partenaires ne sont pas vérifiées.

## E-mails de sécurité obligatoires

Cinq e-mails de sécurité sont facultatifs pour chaque utilisateur : connexion depuis un nouvel appareil, code d'appareil approuvé, jeton d'API créé, verrouillage après des échecs de connexion et session révoquée. Une organisation peut rendre chacun d'eux obligatoire. Un membre qui s'en est désabonné reçoit quand même un e-mail obligatoire, et la page Notifications affiche son interrupteur verrouillé avec le nom de l'organisation qui l'exige. Un utilisateur qui n'appartient à aucune organisation de ce type garde son propre choix.

## Niveaux de sécurité

La carte Niveau de sécurité propose trois préréglages. Standard correspond à ce qu'une organisation a avant tout changement, à l'exception du délai de grâce à deux facteurs, qui commence à 14 jours. Renforcé et Strict fixent chacun un seuil plus strict pour les paramètres ci-dessous. Les valeurs sont écrites comme dans l'export de conformité : `off` signifie aucune limite, `none` une liste vide, et `≤ 60` un plafond en minutes.

| Paramètre | Clé d'export | Standard | Renforcé | Rigoureux |
|---|---|---|---|---|
| Exiger l'authentification à deux facteurs | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Délai de grâce à deux facteurs (jours) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Délai d'inactivité de la session (minutes) | `session.idleMinutes` | `off` | `720` | `60` |
| Durée de la session (heures) | `session.absoluteHours` | `off` | `168` | `24` |
| Durée maximale des jetons d'API (jours) | `token.apiMaxDays` | `365` | `90` | `30` |
| Les jetons d'API doivent expirer | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Durée maximale des autorisations d'agent (jours) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Durée maximale de la fenêtre sans surveillance (heures) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| E-mails de sécurité obligatoires | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Verrouillage par inactivité du stockage, maximum (minutes) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Fenêtre d'approbation, maximum (minutes) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Autorisation à risque | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Réinviter après un changement de clé | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimum de réauthentification | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Modes IA désactivés | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Validité du pass SSH (jours) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Reprise du dépôt par une autre organisation | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Le réglage de reprise du dépôt définit comment une autre organisation payante peut reprendre un dépôt lié à cette organisation : avec une preuve de la clé du dépôt, puis 7 ou 30 jours pour s'y opposer, ou uniquement avec l'accord d'un propriétaire ou du support. La reprise avec une preuve n'est pas encore disponible : aujourd'hui, un transfert nécessite donc cet accord à tous les niveaux.

Renforcé et Strict rendent aussi certains e-mails de sécurité obligatoires. Les paramètres du stockage de configuration ne s'appliquent qu'à une organisation qui en possède un. Un préréglage ne touche jamais aux protections de la liste de contrôle, comme l'obligation de passkey ou le contact de sécurité.

## Personnalisé et niveau atteint

La carte affiche le libellé actuel et le niveau que l'organisation atteint. Le niveau atteint est le plus élevé dont les valeurs actuelles respectent tous les seuils. Le libellé est le niveau appliqué tant que chacun de ses seuils est respecté. Un paramètre passé à une valeur plus souple que le seuil du niveau appliqué fait passer le libellé à Personnalisé, et durcir un paramètre au-delà d'un niveau conserve le libellé. En mode Personnalisé, chaque paramètre se modifie séparément.

Une organisation qui n'a jamais appliqué de niveau reçoit une seule fois le niveau qu'elle atteint ; rien de ce qu'elle a réglé ne change.

## Aperçu et application

Choisir un niveau affiche un aperçu avant tout changement : chaque paramètre qui bouge, avec son ancienne et sa nouvelle valeur, et l'impact :

- les membres sans authentification à deux facteurs et le délai qu'ils reçoivent ;
- les sessions qui prennent fin à leur prochain renouvellement, et leurs membres ;
- les jetons d'API et les délégations d'agents raccourcis, et les fenêtres sans surveillance qui se ferment ;
- les membres dont les e-mails désactivés deviennent obligatoires ;
- les choix de verrouillage par inactivité des membres qui sont plafonnés.

La confirmation applique exactement le plan de l'aperçu et demande une session élevée. Si une valeur a changé depuis l'aperçu, l'application est refusée avec `LEVEL_PREVIEW_STALE` et un nouvel aperçu est nécessaire. Chaque paramètre que le plan durcit s'applique immédiatement ; ceux qu'il assouplit attendent ensemble sous forme d'une seule modification retenue. Le minimum de vérification renforcée et la liste des modes d'IA font partie de la politique scellée du stockage de configuration, que le serveur ne peut pas écrire : l'application les laisse en attente jusqu'à leur enregistrement depuis un stockage de configuration déverrouillé. Le niveau n'est consigné qu'une fois entièrement appliqué : tant qu'une étape est en attente ou qu'une modification est retenue, le libellé continue de suivre le niveau consigné auparavant (voir [Personnalisé et niveau atteint](#custom-and-meets)), et appliquer de nouveau le niveau une fois cette partie effectuée le consigne.

## Liste de contrôle de sécurité

La carte Liste de contrôle de sécurité énumère les protections qu'aucun préréglage ne règle, chacune avec un état et, tant qu'elle reste ouverte, un lien pour la corriger :

- une passkey exigée pour déverrouiller le stockage de configuration ;
- une clé d'approbation distincte ;
- l'isolation des équipes et son application sur la machine ;
- un contact de sécurité ;
- la récupération du propriétaire : un deuxième propriétaire ou admin, ou un emplacement de kit de récupération détenu par le propriétaire ;
- des codes de secours enregistrés par le propriétaire et par chaque admin qui utilise une application d'authentification ;
- l'authentification à deux facteurs pour chaque propriétaire et admin ;
- des domaines d'invitation définis.

Une ligne est faite, à faire, pas encore disponible (une protection que Rediacc ne propose pas pour l'instant, comme une liste d'adresses IP autorisées ou un export d'audit) ou non applicable (une ligne du stockage de configuration dans une organisation qui n'en a pas, ou l'isolation par équipe dans une organisation qui n'y est jamais passée, puisque le passage n'est pas disponible dans cette version). L'[authentification unique](/fr/docs/single-sign-on), SCIM et les domaines vérifiés sont facultatifs : chacun compte comme fait dès qu'il est utilisé, comme non applicable avant, et ne change pas le score. Le score est le poids atteint rapporté au poids applicable, sur 100, sur les lignes et chaque paramètre de niveau ; un paramètre de niveau compte comme atteint au seuil de Renforcé ou plus strict.

## Modifications retenues

Une modification qui assouplit un paramètre de niveau ne s'applique pas immédiatement, quelle que soit la page d'où elle vient : les paramètres de l'organisation, les réglages de session, d'approbation et de pass SSH du stockage de configuration, l'Autorisation à risque, l'interrupteur de réinvitation, l'enregistrement de politique ou l'application d'un niveau. Deux sortes de réglages sans niveau sont retenues de la même façon : l'interrupteur contre les suppressions par des IA connectées et les limites sur qui peut accéder aux applications. La réponse est HTTP 202 avec les valeurs inchangées, et la carte Modifications de sécurité en attente affiche la modification.

- Un deuxième propriétaire ou admin, autre que l'auteur de la proposition, l'approuve avec l'authentification à deux facteurs et une session élevée, et elle s'applique immédiatement.
- Une organisation sans deuxième propriétaire ni admin l'applique après 24 heures, sauf si un propriétaire ou un admin l'annule avant.
- Une modification retenue expire au bout de 7 jours et n'applique rien.

Un durcissement s'applique immédiatement. L'obligation de passkey, la clé d'approbation distincte et les domaines d'invitation s'appliquent immédiatement dans les deux sens. Proposer une modification demande l'authentification à deux facteurs de son auteur.

## Alertes de dérive

Quand un assouplissement s'applique, ou que le libellé passe à Personnalisé, un événement `org.security.posture_drift` enregistre l'ancien et le nouveau libellé, les paramètres, l'auteur et l'approbateur. Chaque propriétaire reçoit une notification, et chaque propriétaire ainsi que le contact de sécurité reçoivent un e-mail. L'alerte est obligatoire : aucune préférence de notification ne la désactive.

## Export de conformité

La carte Export de conformité télécharge, pour les propriétaires et les admins, un fichier JSON ou CSV : une ligne par paramètre avec sa valeur actuelle, sa valeur à chaque niveau, le libellé et le niveau atteint, les contrôles SOC 2 et ISO 27001 et la dernière modification avec son auteur et son approbateur, puis les lignes de la liste de contrôle et le score. Chaque téléchargement écrit un événement `org.security.exported`. Les pages [SOC 2](/fr/docs/legal-soc2) et [ISO 27001](/fr/docs/legal-iso27001) rattachent chaque clé d'export à ses contrôles.
