---
title: "Réponse aux incidents de sécurité"
description: "Comment Rediacc traite ses propres incidents de sécurité : les avis par étapes aux clients, les champs de l'art. 33(3) du RGPD, le chemin de déclaration du CRA, et ce que reçoivent les clients."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: fr
sourceHash: "5872c4e2491707fc"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Cette page décrit ce qui se passe lorsque Rediacc lui-même subit un incident de sécurité, comme une compromission de ses propres systèmes ou une vulnérabilité activement exploitée dans ses produits. Les incidents à l'intérieur des propres dépôts d'un client sont à enquêter et à déclarer par le client, et Rediacc fournit l'outillage de preuves ([Réponse aux incidents](/fr/docs/incident-response)). Les signalements de vulnérabilités venant de l'extérieur suivent la [politique de divulgation](/fr/docs/security-disclosure-policy).

## Étapes

Chaque incident a une horloge qui démarre lorsque Rediacc en a connaissance. Les informations sont publiées par étapes, car le tableau complet est rarement connu le premier jour et l'art. 33(4) du RGPD autorise une communication échelonnée.

| Étape | Échéance | Contenu |
|---|---|---|
| Alerte précoce | Sous 24 heures | Ce que l'on sait jusqu'ici, et si des actes malveillants sont soupçonnés |
| Notification | Sous 72 heures | La nature de l'incident, une évaluation initiale et les mesures prises |
| Rapport final | Sous un mois après la notification ; 14 jours après qu'une mesure corrective ou d'atténuation est disponible pour une vulnérabilité activement exploitée | Une description détaillée, la cause racine, et les mesures appliquées et en cours |

## Champs de l'art. 33(3)

Chaque étape porte les quatre éléments de l'art. 33(3) du RGPD :

1. La nature de la violation, avec les catégories et le nombre approximatif de personnes concernées et d'enregistrements.
2. Le nom et les coordonnées du point de contact.
3. Les conséquences probables.
4. Les mesures prises ou proposées, y compris les mesures visant à atténuer les effets négatifs.

Une valeur pas encore connue est indiquée comme telle, avec la date à laquelle elle le sera.

## Ce que reçoivent les clients

Lorsqu'un incident touche une organisation :

- Chaque étape arrive sous forme d'avis dans le portail et d'e-mail aux propriétaires, aux administrateurs et au contact sécurité. Les préférences de notification ne s'appliquent pas, car ce sont des communications de sécurité.
- Une bannière du portail renvoie à la page de l'incident, qui affiche chaque étape publiée.
- Chaque étape propose un bundle STIX 2.1 avec les indicateurs de compromission pour les outils de sécurité.

Une organisation qui n'est pas touchée ne reçoit rien. Les propriétaires et les administrateurs définissent le contact sécurité dans le portail.

## Déclarations réglementaires

- **RGPD.** Lorsque Rediacc est sous-traitant, l'avis par étapes informe le responsable du traitement dans les meilleurs délais (art. 33(2)), et le responsable du traitement décide de notifier son autorité. Lorsque Rediacc est responsable du traitement, il notifie l'autorité de contrôle compétente dans les 72 heures lorsque c'est possible (art. 33(1)).
- **Cyber Resilience Act.** À partir du 11 septembre 2026, l'art. 14 du règlement (UE) 2024/2847 exige qu'un fabricant déclare une vulnérabilité activement exploitée ou un incident grave au CSIRT désigné et à l'ENISA par la plateforme de déclaration unique, selon les mêmes étapes de 24 heures, 72 heures et finale. Un seul enregistrement d'incident alimente l'avis aux clients et la déclaration.

## Signaler un incident présumé

Toute personne qui soupçonne un incident touchant Rediacc, y compris un client qui constate un comportement inattendu dans un composant de Rediacc, écrit à [security@rediacc.com](mailto:security@rediacc.com).

## Voir aussi

- [Politique de divulgation des vulnérabilités](/fr/docs/security-disclosure-policy)
- [Réponse aux incidents](/fr/docs/incident-response)
- [Rapports d'incident](/fr/docs/incident-reports)
