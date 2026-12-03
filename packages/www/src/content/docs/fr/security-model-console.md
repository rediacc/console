---
title: "Modèle de sécurité : console, machines et navigateur"
description: "Comment le service de commandes, les passes de machine et le navigateur protègent les secrets, et ce qu'aucune conception ne peut empêcher."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: fr
sourceHash: "af1132aef1930d98"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Modèle de sécurité : console, machines et navigateur

Cette page couvre ce qui protège une commande exécutée depuis la console web, comment les personnes atteignent les machines et ce que garde le navigateur. Le modèle plus large figure dans [Modèle de sécurité](/fr/docs/security-model).

## Le service de commandes

Le service de commandes exécute les commandes pour la [console web](/fr/docs/web-console) ([Proxy et exécuteur](/fr/docs/proxy-and-executor)).

- Le navigateur vérifie la clé signée du service, épinglée dans l'application web et la CLI, avant de lui sceller quoi que ce soit.
- Ce que le navigateur scelle est lié à la session, à l'organisation et à la cible.
- Les sessions se terminent après 30 minutes d'inactivité et 8 heures au plus.
- Chaque commande et sa sortie sont scellées de bout en bout. Le service ne reçoit que ce dont chaque commande a besoin, et le travail sans surveillance ne reçoit que les machines et les dépôts approuvés pour lui.
- Une machine sans identité d'hôte enregistrée est refusée jusqu'à ce qu'un administrateur l'enregistre une fois : analyser, puis confirmer.

Le service hébergé ne voit que ce dont une commande a besoin, pendant quelques minutes. Un service auto-hébergé et la CLI s'exécutent sur les propres hôtes de l'organisation : aucun système de Rediacc ne voit donc le secret.

## Accès aux machines

Les personnes atteignent les machines avec des passes de machine de courte durée : des certificats SSH valables environ 8 heures, émis sous une autorité que détiennent les administrateurs. Un membre retiré perd l'accès aux machines à l'expiration de sa passe, ou aussitôt par la coupure d'urgence.

## Dans le navigateur

- La clé de l'organisation reste dans un seul worker d'arrière-plan et ne peut pas être exportée.
- Les pages affichent les secrets masqués et révèlent une valeur à la fois, pendant 2 minutes.
- Une politique de sécurité du contenu stricte n'autorise que les scripts provenant de l'origine propre de l'application web.

## Ce qu'aucune conception ne peut empêcher

- Les outils de développement dans le navigateur déverrouillé d'une personne.
- Un script qui s'exécute dans la page pendant qu'elle est déverrouillée.
- Une application web malveillante servie par un serveur non fiable.
- Les extensions de navigateur qui ont accès à la page.

## Voir aussi

- [Modèle de sécurité](/fr/docs/security-model)
- [Console web](/fr/docs/web-console)
- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
