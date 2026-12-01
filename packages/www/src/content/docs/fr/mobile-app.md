---
title: Application mobile
description: Alertes dans le navigateur et dans l'app du store, réglage du serveur, déverrouillage par le téléphone et builds de test non signés de l'app Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: fr
sourceHash: "8ec4ce92333883e2"
sourceCommit: "910deb4e3d0001d4d3a4c6641ed0cf525923f0ef"
---

# Application mobile

L'app Rediacc est une enveloppe native légère autour du portail web. Elle ouvre le portail du serveur qui héberge le compte, de sorte que chaque écran correspond à ce serveur.

## Alertes

Les alertes ne portent que des identifiants, jamais de données de dépôt, et ouvrent l'approbation, le cas ou le chat automatisé qu'elles désignent.

- **Les alertes du navigateur** fonctionnent sur toutes les installations. Le portail peut être installé comme une app depuis le navigateur, et le navigateur affiche une notification système même lorsque l'onglet est fermé. Elles s'activent depuis la carte des paramètres.
- **Les alertes de l'app du store** sont des notifications natives envoyées depuis le cloud Rediacc. Les installations gérées par une entreprise ne les relaient qu'une fois que l'administrateur a activé le relais. Le relais transporte un identifiant d'installation et un identifiant opaque, jamais de contenu.

## Choisir le serveur

Le premier écran demande sur quel serveur Rediacc se trouve le compte. Le cloud Rediacc propose eu, us et asia. Une entreprise qui exploite Rediacc elle-même saisit sa propre adresse, par exemple `https://portal.example.com`. L'adresse est vérifiée auprès des informations publiques du serveur et de la version de son API avant d'être enregistrée. Plusieurs serveurs peuvent être enregistrés, et l'app ouvre celui qui est sélectionné.

## Déverrouillage par le téléphone

Le déverrouillage de la configuration passe par une passkey du téléphone. L'app appelle le service de passkeys de la plateforme avec l'extension PRF : la clé est dérivée sur l'appareil et le serveur ne la voit jamais. Sur un serveur personnalisé, iOS se connecte par la feuille d'authentification web du système, sur les pages du serveur lui-même.

## Builds non signés

Les builds de test restent non signés tant que les comptes de store n'existent pas : un APK de débogage Android, un bundle Android et un build pour le simulateur iOS. La [page de téléchargements](/fr/downloads) les liste avec leurs sommes SHA-256, et un build doit être vérifié avec sa somme avant d'être installé. Les builds Android s'exécutent sur un émulateur avec un fournisseur d'identifiants de test, ce qui permet de tester le déverrouillage sans téléphone physique.
