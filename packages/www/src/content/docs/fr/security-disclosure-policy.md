---
title: "Politique de divulgation des vulnérabilités"
description: "Comment signaler une vulnérabilité de sécurité dans Rediacc : périmètre, protection juridique, comment signaler et quels délais de réponse attendre."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: fr
sourceHash: "a05083f327bd078d"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Rediacc accueille les signalements de vulnérabilités de sécurité dans ses produits et services. Cette politique indique ce qui est dans le périmètre, comment signaler et ce qu'une personne qui signale peut attendre. Le fichier de contact lisible par une machine se trouve à `/.well-known/security.txt` (RFC 9116).

## Périmètre

Dans le périmètre :

- La CLI `rdc` et l'orchestrateur de machines `renet`.
- Le serveur de comptes, son portail web et son API.
- Les sites web de Rediacc sous `rediacc.com` et `rediacc.cloud`.
- Les artefacts de publication : binaires, images de conteneurs et installateurs.

Hors du périmètre :

- Les constats qui exigent un accès physique à une machine, ou un point de terminaison que la personne qui signale contrôle déjà.
- Le déni de service par volume, le spam et l'ingénierie sociale visant le personnel.
- Les rapports de scanners automatiques sans impact démontré.
- Les vulnérabilités de logiciels tiers que Rediacc redistribue sans modification. Elles vont au projet en amont, une copie étant la bienvenue ici.

## Comment signaler

Envoyez le signalement à [security@rediacc.com](mailto:security@rediacc.com), en anglais si possible, avec :

1. Le produit et la version concernés, ou l'URL.
2. Les étapes pour reproduire, ou une preuve de concept.
3. L'impact attendu.
4. Si le problème est déjà public ou exploité.
5. Une adresse de contact, et si une mention de crédit est souhaitée.

Les vraies données de clients restent hors du signalement : une preuve d'accès minimale suffit.

## Protection juridique (safe harbour)

Rediacc n'engagera ni ne soutiendra aucune action en justice contre une personne qui signale de bonne foi, c'est-à-dire qui :

- Ne teste que ses propres comptes, machines et données, ou des actifs que Rediacc possède.
- S'arrête à la preuve du problème, sans lire, modifier, copier ni supprimer les données d'autrui.
- Ne dégrade pas le service pour les autres utilisateurs.
- Signale rapidement et garde les détails confidentiels jusqu'à la date de divulgation.

Un travail dans ces limites est considéré comme autorisé, et Rediacc le dira à un tiers qui le demande.

## Délais de réponse

| Étape | Objectif |
|---|---|
| Accusé de réception | 2 jours ouvrés |
| Première évaluation, avec la gravité | 5 jours ouvrés |
| Points d'avancement tant que le dossier est ouvert | Au moins tous les 14 jours |
| Correction ou atténuation, problème critique | 14 jours après l'évaluation |
| Correction ou atténuation, autres problèmes confirmés | 90 jours après l'évaluation |

Un signalement qui demande plus de temps reçoit une explication et une nouvelle date.

## Divulgation coordonnée

Les détails sont publiés avec la correction, normalement dans les 90 jours suivant la première évaluation. Une personne qui souhaite une publication plus tôt ou plus tard propose une date, et les deux parties s'accordent sur une. Une vulnérabilité déjà exploitée dans la nature est traitée comme un incident ([Réponse aux incidents de sécurité](/fr/docs/security-incident-response)).

## Reconnaissance

Un signalement confirmé est mentionné dans les notes de version ou l'avis, sous le nom ou le pseudonyme choisi par la personne qui signale. Rediacc ne gère pas de programme de primes payant.

## Voir aussi

- [Réponse aux incidents de sécurité](/fr/docs/security-incident-response)
- [Sécurité du compte et API](/fr/docs/account-security)
