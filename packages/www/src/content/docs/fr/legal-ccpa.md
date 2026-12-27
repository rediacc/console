---
title: "Conformité CCPA"
description: "Comment le modèle auto-hébergé de Rediacc répond aux exigences du California Consumer Privacy Act pour la protection des données des consommateurs."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: fr
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Le California Consumer Privacy Act (CCPA) est une loi de l'État de Californie qui accorde aux consommateurs californiens des droits sur leurs informations personnelles, notamment le droit de savoir quelles données sont collectées, le droit de les supprimer et le droit de refuser leur vente.

Référence : [Procureur général de Californie, CCPA](https://oag.ca.gov/privacy/ccpa)

## Correspondance des droits des consommateurs

Le CCPA se concentre sur les droits des consommateurs liés aux informations personnelles. Rediacc est un outil auto-hébergé déployé sur votre infrastructure, et non un service tiers qui collecte ou vend des données de consommateurs. Le tableau ci-dessous montre comment Rediacc soutient la conformité de votre organisation au CCPA.

| Droit CCPA | Exigence | Capacité Rediacc |
|-----------|----------|-----------------|
| Droit de savoir (1798.100) | Divulguer les catégories et finalités des données collectées | Les journaux d'audit tracent toutes les opérations de données. Auto-hébergé : votre organisation conserve une visibilité complète sur les données présentes dans chaque dépôt. |
| Droit de suppression (1798.105) | Supprimer les informations personnelles du consommateur sur demande | `rdc repo delete` arrête une application et supprime son volume chiffré au bout d'au moins 7 jours. Pour l'effacer sans cette attente, une personne ajoute `--now` dans un terminal. Un fork supprimé est retiré immédiatement. [Effacement](/fr/docs/legal-gdpr#erasure) nomme les copies qui restent jusqu'à ce qu'elles soient traitées. |
| Droit de refus (1798.120) | Ne pas vendre ni partager les informations personnelles | Les données des dépôts restent sur vos serveurs. Rediacc ne les reçoit que sous forme de sauvegardes chiffrées, si vous utilisez son stockage de sauvegarde hébergé, et sous la forme de ce que lisent le service de commandes hébergé et le chat IA, si vous les utilisez. Rediacc ne vend pas d'informations personnelles. Le magasin de configuration est chiffré côté client ; son serveur ne peut donc pas le lire. |
| Sécurité des données (1798.150) | Mettre en place des mesures de sécurité raisonnables | Chiffrement AES-256 au repos par dépôt, isolation réseau, accès SSH uniquement, Docker daemons isolés, journalisation d'audit. Le magasin de configuration est chiffré côté client. |

## Statut de fournisseur de services

Rediacc n'a pas accès aux données des consommateurs contenues dans vos dépôts, à l'exception de ce que lisent [le service de commandes hébergé](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) et le chat IA lorsque vous les utilisez. Votre équipe informatique exploite Rediacc sur votre propre infrastructure. L'entreprise Rediacc reçoit toutefois des données de compte, des données de licence et de la télémétrie, comme l'indique la [Politique de confidentialité](/fr/privacy-policy), ainsi que des configurations et sauvegardes chiffrées si vous utilisez son stockage hébergé. Les implications :

- Sans le service de commandes hébergé et le chat IA, Rediacc ne traite pas les données des dépôts qui se trouvent sur les machines du client
- Pour les services hébergés, comme le stockage de configuration et de sauvegarde, le service de commandes hébergé et le chat IA, l'[Accord de traitement des données](/fr/data-processing-agreement) s'applique
- Vos obligations CCPA se situent entre votre organisation et vos consommateurs

## Inventaire des données

Chaque dépôt Rediacc est une unité de données discrète et chiffrée avec un GUID unique. Vous pouvez inventorier précisément quelles données existent et où :

- `rdc machine status <machine> --repositories` liste tous les dépôts sur une machine avec leur taille et leur état de montage
- Chaque dépôt est isolé au niveau du système de fichiers, du réseau et des conteneurs
- Les relations de fork sont tracées, vous permettant d'identifier toutes les copies d'un jeu de données

Le CCPA exige une cartographie des données. Le modèle de dépôts de Rediacc la fournit : un GUID par jeu de données, énumérable par machine, avec un suivi de la lignée des forks.
