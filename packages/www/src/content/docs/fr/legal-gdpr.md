---
title: "Conformité RGPD"
description: "Comment l'architecture auto-hébergée de Rediacc répond aux exigences du RGPD en matière de protection des données et de vie privée."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: fr
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Le Règlement général sur la protection des données (RGPD) encadre la collecte, le traitement et le stockage des données personnelles des personnes dans l'UE. Texte complet : [Règlement (UE) 2016/679](https://gdpr-info.eu/).

Rediacc est auto-hébergé : les données des dépôts restent sur les machines du client, et le client décide de ce qu'elles contiennent. Cette page met en correspondance les articles concernés avec le comportement du produit. La responsabilité juridique reste celle du responsable du traitement.

## Correspondance par article

| Article | Exigence | Capacité de Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principes | Minimisation, intégrité, confidentialité | Les forks sont faits sur la même machine sans transfert réseau. Chaque dépôt est chiffré au repos avec sa propre clé. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), effacement | Supprimer les données personnelles sur demande | `rdc repo delete` arrête une application, et sa machine supprime le disque au bout d'au moins 7 jours, ou immédiatement quand une personne ajoute `--now`. Voir Effacement ci-dessous. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), dès la conception | Protection de la vie privée par défaut | Le chiffrement est toujours actif. Les dépôts sont isolés les uns des autres. Le stockage de configuration est chiffré côté client. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), sous-traitant | Traitement par un tiers | Les forks et les clones restent sur les machines du client. Les sauvegardes vont vers les destinations choisies par le client ; le stockage hébergé de Rediacc tourne chez Cloudflare, une entreprise américaine, et les reçoit chiffrées. Rediacc est le sous-traitant de ce que lisent le service de commandes hébergé et le chat IA. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), registres | Registres de traitement | Le journal d'audit couvre l'authentification, les tokens d'API, les opérations du stockage de configuration, les licences et les opérations sur les machines, avec un export JSON depuis la page d'activité du portail. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), sécurité | Mesures techniques appropriées | Chiffrement au repos, isolation par dépôt, accès aux machines uniquement par SSH, tokens d'API limités et authentification à deux facteurs facultative. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), notification de violation | Notification sous 72 heures | Les horloges d'incident comptent 72 heures à partir de la prise de connaissance, et les rapports par étapes font correspondre leurs champs à l'art. 33(3). |

## Effacement

Une demande concerne généralement une seule personne. Supprimez les enregistrements de cette personne dans l'application elle-même. Les copies faites auparavant les contiennent encore : les forks, les sauvegardes et les disques énumérés ci-dessous.

`rdc repo delete` arrête une application, et sa machine conserve le volume chiffré au moins 7 jours, pour qu'une erreur puisse être annulée. Pour effacer une application sans cette attente, une personne exécute `rdc repo delete <repo>@<machine> --now` dans un terminal. La même commande met fin à l'attente d'une application déjà supprimée. Le volume d'un fork est supprimé immédiatement.

Les éléments suivants survivent au volume si on ne s'en occupe pas :

- **Les sauvegardes cloud** expirent d'elles-mêmes quelque temps après la suppression, si une personne a approuvé celle-ci. Après une suppression sans cette approbation, par exemple par un script ou une IA, elles restent jusqu'à ce qu'une personne les supprime avec `rdc backup purge`. Une personne ajoute `--now --purge-backups` pour les faire supprimer plus tôt : la suppression commence à la fin du délai de [destruction différée](/fr/docs/backup-restore-retention#delayed-destruction) réglé dans le compte, 7 jours par défaut. Avec un délai de 0, elle commence immédiatement.
- **Les entrées de configuration.** L'entrée de configuration d'une application ou d'un fork supprimés reste, avec la clé de disque qui ouvre ses sauvegardes, jusqu'à sa purge, par exemple avec `rdc repo admin archive purge <name>`. Après `--now`, la commande montre comment effacer aussi la clé.
- **Les anciens disques après un déplacement.** `rdc repo migrate` laisse l'ancien disque sur l'ancienne machine au moins 7 jours, et avec `--keep-source` jusqu'à ce qu'une personne le supprime. `rdc repo deleted list` affiche chaque disque conservé, avec le moment le plus tôt où il peut être retiré.
- **Les copies qui ont été mises de côté.** Une copie qu'un push ou un pull a [mise de côté](/fr/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) reste jusqu'à ce qu'une personne la supprime.

Les copies sur d'autres machines, les sauvegardes vers d'autres destinations et les exports restent à supprimer par le client.

## Notification de violation

Sur les forfaits payants, la réponse aux incidents lance les horloges de 24 heures et 72 heures lorsqu'un incident est déclaré. Le mois pour le rapport final court à partir de la notification. Les enregistrements de flux réseau des dépôts choisis sont prévus et ne sont pas encore disponibles sur les comptes que Rediacc héberge. Ils montrent le volume et la destination, pas le contenu. Le caractère notifiable d'une violation, et ce qui est déposé, restent l'appréciation du responsable du traitement. Voir [Rapports d'incident](/fr/docs/incident-reports).

## Copies hors production

Un fork de la production contient des données de production. Le hook `up()` du Rediaccfile peut exécuter des scripts d'assainissement après un fork, par exemple retirer les données personnelles des bases de données et les tokens des sessions, de sorte que les copies de développement gardent la structure sans les identités. Rediacc n'exécute pas ces scripts automatiquement : ils appartiennent au client.

## Responsable du traitement et sous-traitant

Pour les données des dépôts, le client est à la fois responsable du traitement et sous-traitant. Pour ce que [le service de commandes hébergé](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) et le chat IA lisent dans les dépôts, Rediacc est le sous-traitant. Si l'organisation a accepté le texte sur Rediacc AI, Anthropic Ireland, Limited répond à la conversation en tant que sous-traitant ultérieur de Rediacc, et Cloudflare, Inc. la transmet. Rediacc exploite le service de comptes, qui traite des données de compte comme les e-mails des membres, les enregistrements de licences et les événements d'audit, et détient des configurations et des sauvegardes hébergées chiffrées avec des clés détenues par le client. Le service tourne chez Cloudflare, une entreprise américaine, sauf si le client l'exploite sur son propre serveur. Le choix de la région est définitif : voir [Régions de données](/fr/docs/data-regions).

## Voir aussi

- [Vue d'ensemble de la conformité](/fr/docs/legal-overview)
- [Souveraineté des données](/fr/docs/legal-data-sovereignty)
- [Stockage de configuration](/fr/docs/config-storage)
