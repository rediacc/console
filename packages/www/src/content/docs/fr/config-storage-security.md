---
title: Sécurité du stockage de configuration
description: "Rediacc peut-il lire les mots de passe et clés enregistrés ? Ce que le stockage de configuration protège ou non, et comment corriger les erreurs."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: fr
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Sécurité du stockage de configuration

Rediacc ne peut lire ni les mots de passe, ni les clés, ni les autres valeurs d'une configuration stockée, car son serveur ne détient aucune clé qui en ouvre une. Une commande ou un chat qui s'exécute sur le service de commandes hébergé, c'est différent : ce service ouvre les parties dont il a besoin dans sa mémoire vive pendant une durée limitée ([ce qu'il ouvre, et pendant combien de temps](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Le stockage de configuration est conçu pour qu'une compromission des données stockées sur le serveur n'expose aucune configuration. Un serveur qui sert une application web modifiée est un cas différent. Cette page indique ce qui est protégé, ce qu'aucune conception ne peut empêcher et comment résoudre les erreurs courantes.

## Ce qui est protégé

Les configurations stockées restent confidentielles face à une compromission du serveur : il ne détient ni clé d'organisation, ni secret de déverrouillage, ni clé privée. Chaque configuration est liée à son magasin, à son équipe et à sa version, de sorte que le serveur ne peut pas en échanger ou en altérer une sans être détecté.

Par défaut, les équipes sont séparées par un **contrôle d'accès côté serveur, et non par une isolation cryptographique** : une même clé d'organisation chiffre les configurations de toutes les équipes, et le serveur impose les équipes qu'un membre peut lire. Avec l'[isolation par équipe](/fr/docs/config-storage#team-isolation), chaque équipe a sa propre clé ; le passage d'une organisation à ce mode n'est pas disponible dans cette version.

## Ce qu'aucune conception ne peut empêcher

Les outils de développement dans le navigateur déverrouillé d'une personne, un script qui s'exécute dans la page pendant qu'elle est déverrouillée, une application web malveillante servie par un serveur non fiable, et les extensions de navigateur qui ont accès à la page.

## Ce que le serveur peut et ne peut pas faire

| Le serveur peut | Le serveur ne peut pas |
|---|---|
| Voir les ID de configuration, les équipes, les numéros de version, les horodatages, les tailles de blobs, le nombre et les types de champs, et les adresses IP des clients | Voir les noms de machines, de dépôts ou de stockages (ils sont masqués) ni aucune valeur de configuration |
| Voir le nombre de parties scellées d'une configuration (chaque machine, dépôt et fournisseur d'IA est une partie à part, de même que les paramètres et les clés), et voir ainsi qu'une partie a été ajoutée ou retirée | Voir le nom d'une partie |
| Refuser, retarder ou supprimer des configurations et leur historique | Servir le contenu d'une configuration à la place d'une autre, ou le modifier, sans que l'appareil le détecte |
| Servir une ancienne version à un appareil qui n'en a jamais vu de plus récente | Servir à la CLI une version plus ancienne que celle qu'elle a déjà vue |
| Vous cacher une version, ou garder une copie d'une version que vous avez effacée | Faire passer une version pour une autre |

## Dans le navigateur

- La clé d'organisation reste dans un seul worker d'arrière-plan du navigateur et ne peut pas être exportée. Un déverrouillage sert tous les onglets ouverts.
- Les secrets apparaissent masqués, et une seule valeur à la fois est révélée pendant 2 minutes.
- La configuration se verrouille à la demande, à la déconnexion ou après la durée d'inactivité choisie par le membre (de 5 minutes à 4 heures, 30 minutes par défaut), plafonnée par l'organisation. Un verrouillage met aussi fin aux sessions de commandes et à l'Autorisation à risque.

## Autres protections

- **La suppression exige de savoir.** Retirer une valeur validée exige de prouver que la valeur était connue : un agent à l'accès partiel ne peut donc pas supprimer silencieusement des champs.
- **Tokens tournants.** Les tokens de configuration changent à chaque requête, sont liés à l'adresse IP de la première utilisation et expirent après 7 jours sans utilisation.
- **Scellé au repos.** Le cache local et les fichiers de jeton ne contiennent les secrets que sous forme de texte chiffré avec une clé du trousseau du système, si bien qu'un fichier de configuration ou une sauvegarde copiés ne les exposent pas tant que le scellement est actif (`rdc config seal off` et `REDIACC_SECRET_STORE=file` le désactivent ; voir [Synchronisation du stockage de config](/fr/docs/config-storage-sync)).
- **Révocation.** Retirer un membre supprime aussitôt ses clés et ses tokens. Ce qu'il a déjà récupéré reste sur son appareil, et le prochain changement de clé empêche son ancienne clé d'ouvrir les versions suivantes.

## Dépannage

| Erreur | Cause | Solution |
|---|---|---|
| PRF non pris en charge | La passkey ne peut pas produire de secret PRF | L'utiliser comme clé d'approbation et déverrouiller avec un fournisseur PRF ou un téléphone via QR |
| X25519 non pris en charge | Navigateur trop ancien | Mettre à jour vers Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+ |
| Déjà configuré | Un magasin existe pour l'organisation | Le gérer à `/account/config-storage` |
| Token expiré | Aucune activité pendant 7 jours, ou un changement de réseau | Exécuter `rdc auth login` ou `rdc vault enable` |
| La configuration est revenue dans une version plus ancienne | Le serveur a renvoyé une copie plus ancienne que celle que l'appareil avait déjà vue | Réessayer, et le signaler si cela persiste |
| Impossible de retirer le dernier membre | Cela verrouillerait définitivement le magasin | Ajouter d'abord un autre membre |
| Approbation refusée | La commande a changé après l'approbation, ou l'approbation a déjà servi | Relancer la commande et l'approuver |

## Voir aussi

- [Stockage de configuration](/fr/docs/config-storage)
- [Modèle de sécurité](/fr/docs/security-model)
- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
