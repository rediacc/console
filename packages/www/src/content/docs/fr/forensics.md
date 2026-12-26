---
title: "Investigation numérique : des preuves issues d'un dépôt compromis"
description: "Enregistrez les flux réseau et les ouvertures de fichiers sensibles par dépôt à un niveau de capture choisi, conservés comme des preuves signées et chaînées qui survivent à une compromission."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: fr
sourceHash: "a4fb641949a85020"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Investigation numérique

L'investigation numérique répond à deux questions après la compromission d'un logiciel à l'intérieur d'un dépôt : quand des données ont été prises, et lesquelles. Rediacc ne peut pas combler une faille dans un logiciel tiers, il enregistre donc des preuves qui survivent à la compromission. Un collecteur sur la machine écrit les enregistrements hors du dépôt, et ils sont envoyés vers un stockage que les administrateurs du client ne peuvent pas modifier. Sur les comptes que Rediacc héberge, ce stockage est prévu et n'est pas encore disponible, aucun enregistrement n'y est donc conservé.

Les enregistrements prouvent le volume, la destination et l'horaire, pas le contenu. Le [workflow d'incident](/fr/docs/incident-response) les lit, et les [rapports d'incident](/fr/docs/incident-reports) les transforment en documents signés destinés à une autorité de contrôle.

## Ce qui est enregistré

La capture se fait par dépôt.

| Enregistrement | Contenu |
|---|---|
| Flux réseau | Heure, processus, adresse et port de destination, protocole, octets sortants et entrants, nom DNS, ASN et pays lorsqu'ils sont connus |
| Ouverture de fichier | Heure, processus et chemin, pour un chemin de la liste sensible |
| Battement de cœur | Un marqueur signé dans chaque lot, de sorte qu'un collecteur arrêté apparaît comme un trou et non comme du silence |

La liste sensible par défaut couvre les fichiers `.env`, les clés, les certificats, les bases de mots de passe et les dumps de bases de données. Un dépôt peut étendre ou remplacer la liste. Les charges utiles et le contenu des fichiers ne sont jamais enregistrés.

## Définir le niveau de capture

Chaque dépôt a un seul niveau. Un niveau supérieur enregistre tout ce que fait un niveau inférieur.

| Niveau | Enregistré |
|---|---|
| `basic` | Un récapitulatif toutes les 5 minutes par destination, port et protocole |
| `standard` | Un enregistrement de flux chaque minute, avec processus et nom DNS |
| `full` | Standard, plus les ouvertures de fichiers sur les chemins sensibles |

```bash
rdc forensics level mail standard
```

Le niveau est plafonné à ce que le forfait inclut, et un forfait sans quota d'investigation n'enregistre rien. L'investigation numérique est réservée aux forfaits payants, et une mise à niveau démarre sans historique. Le quota d'investigation d'un forfait est égal au quart de son quota de stockage de sauvegarde ([Tarifs](/fr/pricing)).

Un dépôt dont le trafic sortant dépasse largement sa propre norme bascule automatiquement en `full` pendant 24 heures ([Investigation numérique : détection](/fr/docs/forensics-detection)).

## Quota et rétention

Lorsque le quota est plein, les enregistrements les plus anciens sont supprimés en premier. Les 7 derniers jours sont verrouillés et jamais supprimés. Si les enregistrements verrouillés dépassent à eux seuls le quota, les nouveaux lots sont refusés, et le niveau retombe à `basic` lorsque l'ingestion projetée ne tiendrait pas. Les propriétaires et les administrateurs sont prévenus à 80 pour cent du quota, à la bascule vers `basic` et lors d'un refus.

Les enregistrements d'un incident déclaré sont conservés jusqu'à 30 jours après la clôture de l'incident ([Réponse aux incidents](/fr/docs/incident-response)).

## Intégrité

Les enregistrements sont envoyés par lots toutes les 30 secondes. Chaque lot est signé par la machine et chaîné au précédent : un lot supprimé ou modifié rompt la chaîne. La machine peut ajouter des enregistrements mais ne peut ni les écraser ni les supprimer. Les lots attendent localement pendant une perte de connectivité. Les fichiers d'audit quotidiens sont chaînés de la même façon.

`rdc forensics verify` et le bouton **Vérifier les preuves** de la page d'investigation recalculent les chaînes et listent chaque trou ou modification.

## Ce que Rediacc peut lire

Le serveur de compte lit les destinations, les ports, les noms de processus, les noms DNS, les nombres d'octets et les chemins de fichiers sensibles, car la chronologie et la détection en ont besoin. Les adresses entrantes des clients sont stockées tronquées et supprimées en entier après 30 jours, et la chaîne se vérifie toujours. Les destinations sortantes restent entières, car ce sont elles les preuves.

Les clients lisent les enregistrements au moyen d'une investigation, qui exige un forfait payant, le rôle de propriétaire ou d'administrateur et une réauthentification récente. Chaque consultation est auditée. Le support de Rediacc ne voit les données d'investigation que dans le cadre d'une autorisation limitée dans le temps que le client délivre. Les conditions de traitement figurent dans l'[accord de traitement des données](/fr/data-processing-agreement).

## Voir aussi

- [Investigation numérique : détection](/fr/docs/forensics-detection)
- [Réponse aux incidents](/fr/docs/incident-response)
- [Rapports d'incident](/fr/docs/incident-reports)
