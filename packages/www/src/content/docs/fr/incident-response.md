---
title: "Réponse aux incidents : enquêter, déclarer et préserver les preuves"
description: "Ouvrez une investigation sur un dépôt ou une machine, vérifiez les preuves, déclarez un incident pour les figer et lancer les horloges de 24 heures et 72 heures, et exportez-le avec rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: fr
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# Réponse aux incidents

Ce workflow couvre un incident à l'intérieur des propres dépôts d'un client. Il lit les enregistrements décrits dans [Investigation numérique](/fr/docs/forensics). Sur les comptes que Rediacc héberge, ces enregistrements sont prévus et ne sont pas encore disponibles. Les incidents dans les propres systèmes de Rediacc suivent [Réponse aux incidents de sécurité](/fr/docs/security-incident-response).

## Accès

L'investigation exige un forfait payant et le rôle de propriétaire ou d'administrateur. L'ouverture d'une investigation demande une réauthentification récente. L'investigation reste ensuite ouverte 60 minutes. Chaque consultation est auditée. Le support de Rediacc ne voit les données que dans le cadre d'une autorisation que le client délivre, qui dure 7 jours au plus et peut être révoquée à tout moment.

Les lectures par la CLI exigent la portée `forensics:read`, et déclarer ou clôturer exige `incident:manage`. Les propriétaires et les administrateurs reçoivent les deux après une approbation élevée dans le navigateur du portail.

## Lire la chronologie

**Enquêter**, dans le portail, demande d'abord une application ou un serveur, puis une période. La liste signale ceux qui n'ont envoyé aucun enregistrement. La page d'une application et celle d'un serveur ont un bouton **Enquêter** qui mène directement à leur chronologie.

La page Investigation fusionne un dépôt ou une machine en une chronologie d'événements d'audit, d'exécutions, de flux réseau, d'ouvertures de fichiers et d'anomalies, sur une fenêtre pouvant atteindre 31 jours. Une période sans preuves apparaît comme une ligne de trou qui nomme la machine et la raison. Les mêmes données sont disponibles depuis la CLI :

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` et `--until` acceptent un instant ISO 8601 ou une durée remontant depuis maintenant, comme `90m`, `24h` ou `7d`. La fenêtre par défaut correspond aux dernières 24 heures.

## Vérifier les preuves

**Vérifier les preuves** recalcule dans le navigateur les chaînes de hachage de la fenêtre et liste chaque trou et chaque modification. Des preuves de plus de 2 Gio sont trop volumineuses pour le navigateur : vérifiez-les donc depuis un répertoire :

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

La commande se termine avec le code `1` lorsqu'elle trouve un trou ou une modification. `--machine-key` fournit une clé de machine de 64 caractères venant de l'extérieur du répertoire et peut être répété.

## Déclarer un incident

Déclarer fige les preuves : l'incident est enregistré avec sa fenêtre, la personne qui l'a déclaré et l'heure de prise de connaissance, la fenêtre est protégée contre la suppression, le dépôt est forké comme instantané étiqueté `incident-<id>`, et la capture bascule en `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Trois horloges démarrent à la prise de connaissance, qui peut être fixée avant la déclaration et jamais après :

| Horloge | Échéance |
|---|---|
| Alerte précoce | 24 heures après la prise de connaissance |
| Notification | 72 heures après la prise de connaissance |
| Rapport final | Un mois calendaire après la notification |

`rdc incident status [id]` affiche chaque horloge comme en attente, à échéance sous 6 heures, en retard ou terminée.

Une étape de machine en échec conserve l'enregistrement, se termine avec le code `1` et nomme la commande qui ne répète que les étapes en échec :

```bash
rdc incident declare mail --resume <id>
```

`--resume` conserve la fenêtre et la prise de connaissance d'origine : il exclut donc `--since`, `--until` et `--aware-at`.

## Exporter les preuves

```bash
rdc incident export <id> --out ./incident-evidence
```

L'export contient l'enregistrement de l'incident, la chronologie et les fichiers de preuves bruts. Les chaînes sont vérifiées au passage, avec le résultat dans `verification.json`. La commande se termine avec le code `1` lorsque les preuves montrent un trou ou une modification. Avec `--stage`, elle écrit à la place un rapport signé ([Rapports d'incident](/fr/docs/incident-reports)).

## Clôturer un incident

```bash
rdc incident close <id>
```

La conservation des preuves prend fin 30 jours après la clôture.

## Voir aussi

- [Investigation numérique](/fr/docs/forensics)
- [Rapports d'incident](/fr/docs/incident-reports)
- [Réponse aux incidents de sécurité](/fr/docs/security-incident-response)
