---
title: "Canaux de publication"
description: "En quoi Edge et Stable diffèrent, et quel canal utiliser."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: fr
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc distribue les mises à jour de la CLI par deux canaux, **Stable** et **Edge**. Les deux se connectent au même produit : un compte, son forfait et ses limites sont donc identiques sur l'un comme sur l'autre. Les canaux ne diffèrent que par la rapidité avec laquelle une publication atteint une installation.

## Comparer les canaux

| | Stable | Edge |
|---|---|---|
| **Cadence de déploiement** | Après 7 jours de maturation sur Edge | À chaque fusion dans main |
| **Idéal pour** | La production et les charges payantes | L'accès anticipé et l'évaluation |
| **Compromis** | Les nouvelles fonctionnalités arrivent jusqu'à 7 jours plus tard | Code plus récent, moins éprouvé |
| **Forfaits, limites, compte et données** | Identiques | Identiques |

Edge est le canal par défaut : les scripts d'installation et `rdc update` l'utilisent sauf si un canal est choisi ou déjà enregistré dans la configuration. La production et les charges payantes choisissent Stable. Les correctifs critiques peuvent être publiés sur Stable sans attendre la maturation.

## Comment fonctionne la promotion

1. Chaque fusion dans main est publiée immédiatement sur Edge.
2. Après 7 jours sur Edge, la publication est promue sur Stable.
3. Un correctif critique peut aller sur les deux canaux à la fois.

Stable retarde donc sur Edge de 7 jours au plus, et la période de maturation détecte les régressions avant qu'elles l'atteignent.

## Un produit, deux canaux

Un compte vit dans sa région de données (`eu.rediacc.cloud`, `us.rediacc.cloud` ou `asia.rediacc.cloud`) quel que soit le canal utilisé. Changer de canal ne touche jamais le compte, ses données ni son abonnement. Voir [Régions de données](/fr/docs/data-regions).

## Changer de canal

La CLI utilise le canal choisi à l'installation. Les commandes d'installation, la configuration des gestionnaires de paquets et les tags Docker par canal figurent dans [Installation](/fr/docs/installation). Pour changer le canal d'une CLI installée :

```bash
rdc update --channel edge
rdc update --channel stable
```

## Politique de version

L'administrateur root d'un déploiement définit les plus anciennes versions de client que le service accepte à **/account/admin/version-policy** : une publication peut ainsi être retirée sans attendre que chaque installation se mette à jour. Chaque type de client (CLI, bureau et web) a sa propre ligne.

1. **Ajouter** avec le nom du type de client, à côté de **Ajouter une politique pour :**, ouvre une nouvelle ligne pour un type de client qui n'en a pas.
2. **Modifier** définit la **Version minimale**, en dessous de laquelle le service refuse le client, et la **Version d'avertissement**, en dessous de laquelle le client est invité à se mettre à jour.
3. **Enregistrer**, ou **Ajouter** dans une nouvelle ligne, consigne la modification avec l'heure et l'administrateur qui l'a faite.

## Voir aussi

- [Installation](/fr/docs/installation)
- [Régions de données](/fr/docs/data-regions)
