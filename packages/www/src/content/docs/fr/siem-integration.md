---
title: Intégration SIEM
description: Acheminez les événements d'audit de Rediacc vers Splunk, OpenSearch, Sentinel ou tout SIEM compatible OpenTelemetry, et lisez les mêmes événements dans le portail.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: fr
sourceHash: "1c4f84349bd88ca4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Intégration SIEM

Chaque événement au niveau du compte (connexion, stockage de configuration, licences) et chaque opération de la CLI au niveau d'une machine (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) est stocké dans le journal d'audit du serveur de comptes et aussi émis comme un enregistrement de journal OpenTelemetry. Un collecteur OpenTelemetry pointé vers le serveur de comptes transmet ces enregistrements à Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch ou tout autre SIEM.

Le déploiement de référence du collecteur se trouve dans le dépôt public sous [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Attributs des enregistrements

Les types d'événements forment une liste fermée, et en ajouter un exige une modification de code contrôlée par la CI : les auteurs de règles peuvent donc s'appuyer sur le vocabulaire.

| Attribut | Signification |
|---|---|
| `event.domain` | Toujours `rediacc.audit` ; filtrez dessus pour ignorer les autres journaux |
| `event.name` | Le type d'événement, comme `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` et ainsi de suite |
| `enduser.id` | L'utilisateur à l'origine |
| `organization.id`, `team.id` | Portée de l'organisation et de l'équipe |
| `audit.data.*` | Les détails aplatis de l'opération |

## Mettre en place le pipeline

1. Déployez le collecteur :

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Il écoute sur `:4318` (OTLP sur HTTP) et affiche par défaut les enregistrements sur sa propre sortie, ce qui est utile pour vérifier d'abord le pipeline.

2. Pointez le serveur de comptes vers lui avec une variable d'environnement, puis redémarrez le serveur. Un serveur sur site la définit dans l'environnement de son processus.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Dans `config.yaml`, décommentez un exportateur et utilisez-le à la place de `debug` dans le pipeline `logs`, puis redémarrez le collecteur. Le fichier contient des exemples pour OpenSearch, Splunk HEC, AWS CloudWatch Logs et Microsoft Sentinel (par l'exportateur Azure Monitor). Tout [exportateur contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) qui accepte les journaux fonctionne aussi.

Les clés sensibles comme les mots de passe, les tokens et les secrets sont masquées dans le collecteur avant l'export.

## Règles de détection

Les événements conviennent aux règles [Sigma](https://sigmahq.io), que `sigma-cli` convertit en requêtes natives pour chaque SIEM. Cette règle détecte un fork de dépôt en échec :

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Fiabilité

L'émission est de type envoyer et oublier. Une panne du collecteur ne bloque ni n'échoue jamais une requête Rediacc, et chaque événement reste conservé dans le journal d'audit. La mise en lots et les nouvelles tentatives du collecteur couvrent les pannes courtes.

## Conformité

Le pipeline d'audit est une entrée des mesures de journalisation et de surveillance des accès comme RGPD art. 30, SOC 2 CC6.1 et CC7.2, PCI DSS exig. 10 et NIS2 art. 21. Les chronologies d'incident, les horloges et les rapports par étapes sont des fonctionnalités distinctes ([Réponse aux incidents](/fr/docs/incident-response)).

## Audit de la console

**/account/console/audit** est la vue dans le portail des actions effectuées par la console web, pour les propriétaires et les administrateurs. Elle répond à la question de savoir qui a exécuté quoi, et c'est la vérification la plus rapide avant de brancher un SIEM.

1. Lisez les enregistrements : exécutions de commandes, enregistrements de configuration et de politique, élévations et révélations, du plus récent au plus ancien, avec l'heure, le type, l'acteur, la cible et le détail. Les acteurs agent et support sont marqués.
2. Filtrez par type d'événement ou par ID d'utilisateur de l'acteur, et sélectionnez **Charger plus** pour des enregistrements plus anciens.
3. Vérifiez la chaîne de hachage. Chaque jour indique intact, rompu ou pas encore compacté, et les enregistrements illisibles sont comptés.

Une organisation sur une offre sans audit voit un aperçu des nombres d'enregistrements quotidiens et un lien vers la page de l'abonnement.

## Voir aussi

- [Supervision](/fr/docs/monitoring)
- [Investigation numérique](/fr/docs/forensics)
- [Modèle de sécurité](/fr/docs/security-model)
