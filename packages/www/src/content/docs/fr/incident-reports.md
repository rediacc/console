---
title: "Rapports d'incident : par étapes, signés et vérifiables"
description: "Générez l'alerte précoce, la notification et le rapport final d'un incident en JSON, STIX 2.1 ou PDF, signés et vérifiables, avec des champs mis en correspondance avec NIS2 et le RGPD."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: fr
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# Rapports d'incident

Un incident déclaré ([Réponse aux incidents](/fr/docs/incident-response)) produit trois rapports par étapes à déposer auprès d'une autorité de contrôle. Les rapports sont prévus et ne sont pas encore disponibles sur les comptes que Rediacc héberge. Rediacc génère les documents à partir des preuves. Le caractère significatif ou à déclarer d'un incident reste l'appréciation du client, et chaque rapport le précise. Rediacc ne dépose rien au nom du client.

## Étapes

Chaque étape reprend les sections de la précédente.

| Étape | Échéance | Ajoute |
|---|---|---|
| Alerte précoce | 24 heures après la prise de connaissance | En-tête, chronologie, indicateurs de compromission, impact malveillant suspecté et transfrontalier |
| Notification | 72 heures après la prise de connaissance | Évaluation initiale, impact sur les données et techniques ATT&CK |
| Finale | Un mois calendaire après la notification | Cause racine et mesures d'atténuation |

Le rapport final suit une notification : générez donc d'abord la notification. Chaque fait indique comment il est connu : observé dans les preuves, saisi par le client, ou déduit. Un fait déduit porte un niveau de confiance et un motif. L'évaluation, les catégories de données, les États membres, la cause suspectée, les actions entreprises, le point de contact et les techniques sont saisis sur la page de l'incident avant la génération.

## Générer un rapport

Là où les rapports sont disponibles, ils se génèrent ainsi :

1. Ouvrez la page de l'incident et renseignez les éléments du client pour l'étape.
2. Téléchargez l'étape dans le format voulu, ou exécutez :

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` ne s'applique qu'avec `--stage` et vaut `json` par défaut. Le fichier porte le nom de son identifiant de rapport.

| Format | Usage |
|---|---|
| JSON | La forme canonique et vérifiable |
| STIX 2.1 | Un bundle d'indicateurs pour les outils de renseignement sur les menaces |
| PDF | Un document lisible avec l'avertissement, un code QR et le hachage du rapport dans chaque pied de page |

Les rapports PDF existent dans toutes les langues du site web.

## Vérifier un rapport

Chaque rapport est signé : toute modification après la signature est donc détectée. Trois contrôles existent :

- **Page de vérification.** Le code QR du PDF ouvre `/account/verify/report/<id>`. Le contrôle s'exécute dans le navigateur et rien n'est envoyé. Un fichier JSON est vérifié en entier. Un PDF ne peut qu'être rapproché du hachage de son rapport : vérifiez donc le JSON dont il provient.
- **CLI.** Pour un rapport JSON :

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  La commande se termine avec le code `1` lorsque le contenu ou la signature ne correspondent pas.
- **Cachet de preuve.** Dans chaque rapport, le résultat de **Vérifier les preuves** pour la fenêtre.

## Table de correspondance des champs

Les champs du rapport correspondent à NIS2 art. 23(4) et à RGPD art. 33(3), de sorte que le contenu se reporte sans ressaisie. Le modèle DORA d'incident majeur (règlement d'exécution (UE) 2025/302, annexe I) forme un jeu de rapports distinct, avec ses propres champs numérotés, et ne découle pas des étapes NIS2. Par exemple, l'heure de prise de connaissance correspond à NIS2 art. 23(4)(a) et RGPD art. 33(1), et la chronologie à l'art. 23(4)(d) et à l'art. 33(3)(a). Un champ sans équivalent dans un régime dit pourquoi.

## Ce qu'un rapport ne prétend pas

- Les enregistrements de flux prouvent le volume et la destination, pas le contenu.
- Le caractère significatif ou à déclarer de l'incident est l'appréciation du client.

## Voir aussi

- [Réponse aux incidents](/fr/docs/incident-response)
- [Investigation numérique](/fr/docs/forensics)
- [Réponse aux incidents de sécurité](/fr/docs/security-incident-response)
