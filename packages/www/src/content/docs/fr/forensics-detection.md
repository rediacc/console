---
title: "Investigation numérique : détection"
description: "Comment l'investigation numérique signale un trafic anormal, bascule un dépôt en capture complète et alerte les propriétaires et les administrateurs."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: fr
sourceHash: "1863590d94209bbb"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Investigation numérique : détection

La capture seule montre ce qui s'est passé une fois que quelqu'un regarde. La détection examine les enregistrements au fur et à mesure de leur arrivée : un dépôt qui commence à faire sortir des données est donc signalé pendant que cela se produit. Chaque dépôt est comparé à son propre historique, jamais à un seuil fixe commun à tous. Sur les comptes que Rediacc héberge, la détection est prévue et n'est pas encore disponible.

## Le déclencheur de pic

À tous les niveaux de capture, un déclencheur surveille les octets sortants par minute. Lorsqu'une minute dépasse dix fois la moyenne mobile propre au dépôt, et dépasse 50 Mio, le dépôt bascule en capture `full` pendant 24 heures. Le déclencheur a d'abord besoin de 24 heures d'observation. Une minute qui déclenche n'alimente pas la moyenne : une exfiltration ne peut donc pas relever la référence censée détecter la suivante.

Le déclencheur s'exécute sur la machine, il réagit donc immédiatement, même hors ligne.

## Détecteurs côté serveur

Le serveur de compte exécute ses propres détecteurs sur les enregistrements entrants, de sorte que la détection survit à une machine compromise. Aucun modèle de langage ne lit les enregistrements individuels.

| Détecteur | Recherche |
|---|---|
| Références par heure de la semaine | Octets, connexions, destinations, noms DNS et processus hors du rythme habituel du dépôt pour cette heure |
| Nouveauté des flux | Un flux différent des flux vus auparavant |
| Valeurs aberrantes par lot | Un lot de flux qui obtient un score aberrant, avec les caractéristiques qui ont déterminé le score |
| Première occurrence | Un processus qui ouvre un fichier sensible qu'il n'avait jamais ouvert |

Chaque constat liste les raisons qui l'ont produit, et son explication est construite à partir de ces raisons.

## Alertes

Un constat devient une notification du portail et un e-mail aux propriétaires, aux administrateurs et au contact sécurité. Un constat sur une machine hors ligne bascule le dépôt de cette machine en `full` et est livré au retour de la connectivité, avec son heure de détection d'origine.

## Mises à jour des détecteurs

Les paramètres des détecteurs sont livrés sous forme de bundles signés, et un bundle non signé ou plus ancien est refusé. Les installations isolées du réseau reçoivent le même bundle signé avec `rdc server bundle`, sauf si `--no-models` est passé.

## Étapes suivantes

1. Ouvrez une investigation sur le dépôt pour voir les flux signalés dans la chronologie.
2. Déclarez un incident pour figer les preuves ([Réponse aux incidents](/fr/docs/incident-response)).

## Voir aussi

- [Investigation numérique](/fr/docs/forensics)
- [Réponse aux incidents](/fr/docs/incident-response)
