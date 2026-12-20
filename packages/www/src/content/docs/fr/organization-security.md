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
sourceHash: "d1e215c6bfe4cba4"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Sécurité de l'organisation

La page Sécurité de l'org du portail définit des protections qui s'appliquent à tous les membres d'une organisation. Cette page couvre l'état à deux facteurs des membres, l'obligation à deux facteurs pour toute l'organisation, les limites des sessions du portail, des jetons, des délégations d'agents et des fenêtres sans surveillance, les domaines d'invitation et les e-mails de sécurité obligatoires.

## État à deux facteurs des membres

Les propriétaires et les admins voient une colonne 2FA sur la page Équipe. Chaque membre affiche TOTP, Passkey ou Aucun, et le filtre Sans 2FA ne liste que les membres qui n'ont ni l'un ni l'autre. Un membre qui n'est ni propriétaire ni admin ne voit pas la colonne, et la requête des membres omet le champ.

Une passkey liée à n'importe quelle identité de config du membre compte comme second facteur, au même titre qu'une application d'authentification.

## Codes de secours

Une fois que la configuration de la 2FA a affiché les codes de secours, le bouton Codes enregistrés note que le membre les a conservés. La confirmation est effacée quand les codes sont régénérés. La ligne Les codes de secours sont enregistrés de la liste de contrôle de sécurité suit cette confirmation. Voir [Sécurité du compte et API](/fr/docs/account-security).

## Imposer la double authentification

Un propriétaire ou un admin active Exiger l'authentification à deux facteurs sur la page Sécurité de l'org. Le changement demande trois choses :

- La personne qui agit a activé la 2FA. Sans elle, la requête est refusée.
- Une session élevée.
- Un délai de grâce de 1 à 30 jours, 14 par défaut. Modifier le délai plus tard ne déplace pas une échéance en cours.

L'activation fixe l'échéance au moment de l'activation plus le délai de grâce, et la page affiche cette date avant la confirmation. Une organisation qui n'a jamais touché au réglage a l'obligation désactivée.

Chaque changement écrit un événement `org.security.setting_changed` avec l'ancienne et la nouvelle valeur.

## Délai de grâce et suspension

Chaque membre sans 2FA se trouve dans l'un de ces trois états :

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
