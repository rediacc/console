---
title: "Conformité PCI DSS"
description: "Comment le chiffrement, l'isolation par dépôt et le journal d'audit de Rediacc correspondent aux exigences de PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: fr
sourceHash: "9b62d022863d0938"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

PCI DSS v4.0.1 s'applique à toute organisation qui stocke, traite ou transmet des données de titulaires de cartes. Référence : [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc est un outillage d'infrastructure et n'est pas un service certifié PCI. L'isolation de ses dépôts et son chiffrement peuvent réduire les systèmes qui détiennent des données de titulaires de cartes. Le périmètre, les preuves et l'évaluation restent le travail de l'organisation avec son évaluateur.

## Correspondance avec les exigences

| Exigence | Capacité de Rediacc |
|-------------|--------------------|
| Exig. 1, contrôles de sécurité réseau | Chaque dépôt s'exécute dans son propre daemon Docker et son propre réseau, et les conteneurs de dépôts différents ne communiquent pas. |
| Exig. 2, configurations sécurisées | Les hooks de cycle de vie du Rediaccfile rendent la configuration reproductible. Les identifiants de chiffrement sont aléatoires. |
| Exig. 3, protéger les données de compte stockées | Chaque dépôt est chiffré au repos avec sa propre clé. |
| Exig. 4, protéger les données en transit | Les opérations distantes s'exécutent par SSH, et les sauvegardes transfèrent des volumes chiffrés. |
| Exig. 6, développement sécurisé | Un fork fournit un environnement de test sans connexion à la production. Un fork contient toujours des données de production : assainissez-le ou traitez-le comme dans le périmètre. |
| Exig. 7, restreindre l'accès | L'accès à un dépôt n'accorde pas l'accès à un autre. Authentification par clé SSH. |
| Exig. 8, identifier et authentifier | Clés SSH, tokens d'API limités avec liaison à l'IP, authentification à deux facteurs facultative. |
| Exig. 9, accès physique | Le client contrôle les machines. Les volumes chiffrés sont illisibles sans les identifiants. |
| Exig. 10, journaliser et surveiller | Le journal d'audit enregistre l'authentification, les tokens d'API, le stockage de configuration, les licences et les opérations sur les machines, filtrables par utilisateur, équipe, type et date, avec export JSON. |
| Exig. 12.8, fournisseurs tiers | Rediacc ne traite pas les données des dépôts, à l'exception des sauvegardes hébergées, qu'elle stocke chiffrées, et de ce que lisent [le service de commandes hébergé](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) et le chat IA lorsque l'organisation les utilise. |

## Segmentation réseau

L'isolation est la valeur par défaut de chaque dépôt, et non un ensemble de règles de pare-feu à maintenir. Un dépôt de traitement de paiements a son propre daemon Docker et son propre réseau, séparés des autres applications de la même machine.

La question de savoir si cette segmentation satisfait l'exigence 1 pour un environnement de données de titulaires de cartes donné relève de l'évaluateur. Les contrôles au niveau de l'hôte, le pare-feu propre de la machine et l'accès à la machine sont hors de la frontière du dépôt.

## Périmètre

L'auto-hébergement peut réduire le périmètre de ces façons :

- Aucun fournisseur cloud ne figure dans le flux de données de titulaires de cartes passant par Rediacc.
- Les identifiants de chiffrement sont conservés dans la configuration du client.
- Le client gère la sécurité physique.

Le service de comptes de Rediacc traite les données de compte et de licences, pas le contenu des dépôts. Gardez les données de titulaires de cartes hors des entrées du stockage de configuration, des noms de dépôts et des tags.

## Voir aussi

- [Vue d'ensemble de la conformité](/fr/docs/legal-overview)
- [Architecture](/fr/docs/architecture)
- [Sécurité du compte](/fr/docs/account-security)
