---
title: "Le test d'intrusion annuel, c'est du théâtre de conformité. L'Article 21(2)(f) de NIS2 vient d'en faire un problème."
description: "NIS2 demande la preuve que les mesures de sécurité et de reprise fonctionnent sur la production actuelle. Un exercice hebdomadaire sur une copie fraîche de la production transforme un test annuel unique en une année d'enregistrements datés."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: fr
audience: "Les responsables SRE, responsables des opérations et ingénieurs sécurité d'entités essentielles ou importantes au sens de NIS2 qui mènent des exercices de reprise et de correctifs."
readerProblem: "Les auditeurs demandent la preuve que les contrôles fonctionnent sur la production actuelle, et l'équipe n'a qu'un test annuel mené contre une préproduction périmée."
benefit: "Un exercice hebdomadaire sur une copie fraîche de la production, avec des enregistrements datés qu'un auditeur peut revérifier, mené par un seul ingénieur."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **En bref.** La plupart des équipes sécurité testent la reprise une fois par an, contre une copie de préproduction qui a cessé de ressembler à la production depuis des mois, alors que l'Article 21(2)(f) de NIS2 demande désormais la preuve que les mesures sont efficaces. Un exercice hebdomadaire sur une copie fraîche de la production remplace ce test unique et périmé par une année de résultats datés.
>
> - **Pour qui :** les responsables SRE, les responsables des opérations et les ingénieurs qui mènent les exercices dans une entité essentielle ou importante.
> - **Le problème :** un « test d'intrusion annuel contre la préproduction » ne montre pas qu'un contrôle fonctionne sur le système réellement en service.
> - **Le résultat :** une routine hebdomadaire qu'un seul ingénieur peut mener : copier la production, tester le changement, prouver la restauration, enregistrer le résultat, supprimer la copie.
> - **Un chiffre :** un dépôt de production de 128 Go a été copié en 7,2 secondes de bout en bout lors de [notre test PocketOS](/fr/blog/i-tested-rediacc-against-the-pocketos-incident).

## Le problème

Demandez à une équipe SRE de taille moyenne quand elle a restauré pour la dernière fois un système entier (applications, bases de données et configurations) et vérifié qu'il fonctionnait. La réponse habituelle : « lors de l'exercice sur table de l'an dernier ».

L'Article 21(2)(f) de NIS2 demande « des politiques et des procédures pour évaluer l'efficacité des mesures de gestion des risques en matière de cybersécurité ». Il ne dit pas « annuel ». L'Article 21(2)(e) ajoute « la sécurité de l'acquisition, du développement et de la maintenance des réseaux et des systèmes d'information, y compris le traitement et la divulgation des vulnérabilités ». Lues ensemble, ces deux mesures attendent que les changements touchant la sécurité soient testés sur un environnement qui ressemble à la production actuelle, avec la preuve que le test a produit un résultat.

L'Article 21(2)(c) ajoute la gestion des sauvegardes et la reprise après sinistre. Une sauvegarde jamais restaurée est un contrôle qui existe, pas un contrôle dont on a montré qu'il fonctionne. La différence entre « nous avons une sauvegarde » et « nous l'avons restaurée mardi dernier et le système restauré a passé un test de fumée » est précisément celle sur laquelle un auditeur s'interroge désormais.

### Pourquoi la préproduction échoue au test

Trois choses séparent la préproduction de la production au moment où une équipe s'en sert pour tester.

**La forme des données.** La production a sa longue traîne : le champ de notes de 8 000 caractères, la ligne historique avec un NULL, le client qui a importé tout l'historique d'un CRM. Un échantillon de 1 % ne la contient pas.

**Le volume.** Une requête qui répond en 50 ms sur 10 000 lignes peut prendre 8 secondes sur 12 millions. Les bogues d'épuisement de ressources dépendent du volume de données.

**La dérive de configuration.** La production accumule des variables d'environnement, des secrets renouvelés, des certificats prolongés et des feature flags censés être désactivés. La préproduction conserve la configuration de l'été dernier. Les failles de sécurité se logent exactement dans ces différences.

Un correctif qui passe en préproduction, un rapport de test d'intrusion propre contre la préproduction et une restauration réussie de la préproduction en disent donc moins qu'il n'y paraît.

### Pourquoi les équipes se contentent de la préproduction

Les outils qui testent sur des données réelles sont facturés au test. Les fonctions de restauration instantanée des éditeurs de sauvegarde montent une sauvegarde pour un test, mais chaque test reste planifié et mené par un ingénieur, si bien que la plupart des équipes le font une fois par trimestre. La virtualisation de bases de données fournit des copies réalistes des bases mais laisse de côté les services applicatifs, les configurations et l'état des conteneurs. Les outils de masquage règlent le volet confidentialité des données de test, pas le volet configuration. Une « restauration dans un environnement parallèle » montée à la main prend des jours par exercice. Quand chaque exercice coûte plus cher à mesure que l'environnement grandit, les exercices se raréfient, et ce qui est rare n'est pas continu.

## Ce qui change

Quand une copie de la production prend quelques secondes et coûte peu d'espace disque tant qu'elle ne diverge pas, un exercice cesse d'être un projet. La copie (Rediacc l'appelle un fork) emporte les données, les conteneurs, la configuration et les hooks de cycle de vie du dépôt, tourne isolée de l'original et est supprimée à la fin de l'exercice. Le fonctionnement des forks est décrit dans [Tutoriel : les forks](/fr/docs/tutorial-forking).

Pour un programme NIS2, trois conséquences en découlent :

- **Le système testé est la production actuelle**, copiée quelques minutes avant le test, et non une préproduction de l'été dernier.
- **Les exercices peuvent avoir lieu chaque semaine** sans fenêtre de changement, car l'original continue de servir pendant que la copie existe.
- **Les identifiants des services externes restent hors de la copie** quand ils sont conservés comme secrets de dépôt : un exercice n'appelle donc pas un prestataire de paiement ou un relais de messagerie avec des clés réelles ([Secrets de dépôt](/fr/docs/repositories-secrets)).

## À quoi cela ressemble

Une routine hebdomadaire pour un dépôt de production, menée par un seul ingénieur. Le dépôt s'appelle ici `orders`.

**1. Copier la production.** Le tag porte la semaine ISO, si bien que l'enregistrement se lit tout seul.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Appliquer le changement à tester sur la copie.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

La session ne s'exécute que dans la copie. L'isolation entre dépôts est décrite dans [Architecture](/fr/docs/architecture).

**3. Lancer le test de fumée de l'équipe sur l'URL propre à la copie.** Cette étape appartient à l'équipe : point de contrôle de santé, connexion, une transaction réelle.

**4. Prouver la restauration.** Restaurer un snapshot sous un nom jetable et le comparer montre que la sauvegarde s'ouvre et correspond :

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` restaure le snapshot sous un nom temporaire, le compare et supprime la copie. `rdc backup check orders` ouvre un snapshot récent avec la phrase secrète et restaure un fichier. Un snapshot qui réussit est marqué `proven` ([Vérifier et réparer les sauvegardes](/fr/docs/backup-restore-verify)).

**5. Enregistrer et nettoyer.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

Quand l'exercice passe par la console web ou par `rdc --proxy`, chaque étape apparaît avec son résultat dans l'[historique des exécutions](/fr/docs/portal-runs) de l'organisation : le fork, la session de test, la vérification et la suppression forment une seule piste datée. Par ailleurs, les changements de configuration, les refus et les révélations effectués via `rdc` sont écrits dans un fichier journal local, chaîné ligne par ligne, que vérifie `rdc config audit verify` ([Journal d'audit](/fr/docs/ai-agents-safety-audit)).

Un ingénieur qui mène cette routine chaque semaine termine l'année avec 52 enregistrements d'exercices datés au lieu d'un seul.

### Quand un incident survient

L'Article 23 de NIS2 fixe trois échéances : une alerte précoce sous 24 heures, une notification sous 72 heures et un rapport final sous un mois à compter de cette notification. Le compte à rebours tourne pendant que l'équipe est encore en train de rétablir le service.

L'arbitrage habituel consiste à choisir entre restaurer pour servir les clients et figer pour conserver les preuves. Une copie supprime cet arbitrage : forkez le dépôt compromis pour conserver son état à des fins d'analyse, et remettez le service en route à côté à partir de la dernière sauvegarde saine.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

Sur les forfaits payants, un incident déclaré lance les comptes à rebours de 24 heures et 72 heures, et le mois pour le rapport final court à partir de la notification. Les trois rapports successifs en JSON signé, STIX 2.1 ou PDF sont prévus et ne sont pas encore disponibles sur les comptes que Rediacc héberge ([Rapports d'incident](/fr/docs/incident-reports)). Les enregistrements de flux réseau sont prévus et ne sont pas encore disponibles sur les comptes que Rediacc héberge. Ils montrent le volume et la destination, pas le contenu ([Forensique](/fr/docs/forensics)).

## Preuves

- **Vitesse de copie :** un dépôt de production de 128 Go a été forké en 7,2 secondes de bout en bout, sur une machine de production dont le disque était presque plein ([test PocketOS](/fr/blog/i-tested-rediacc-against-the-pocketos-incident)). D'autres matériels et d'autres organisations de dépôts donnent d'autres chiffres ; la routine d'exercice doit être chronométrée sur le plus gros dépôt de l'équipe.
- **Preuve de restauration :** un snapshot n'est marqué `proven` qu'après que `rdc backup check orders` ou `--restore-test` a ouvert du contenu réel avec la phrase secrète ([Vérifier et réparer les sauvegardes](/fr/docs/backup-restore-verify)).
- **Preuve d'intégrité :** le journal d'audit local chaîne chaque ligne à la précédente ; une ligne modifiée ou supprimée rompt donc la chaîne à partir de ce point ([Journal d'audit](/fr/docs/ai-agents-safety-audit)).

## Limites

| Ce que fournit Rediacc | Ce qui reste à l'équipe |
|---|---|
| Une copie fraîche et isolée de la production pour chaque exercice | Le test d'intrusion lui-même : une red team ou un cabinet spécialisé fait toujours les tests |
| Des tests de restauration qui marquent un snapshot `proven` | Les tests de fumée et ce que « fonctionner » signifie pour chaque application |
| Un historique daté de chaque commande lancée via la console web ou `--proxy` | Les runbooks : quand forker, basculer, prévenir les clients, appeler les forces de l'ordre |
| Des comptes à rebours d'incident et des brouillons signés des rapports successifs (forfaits payants) | Décider si un incident doit être notifié, et le déclarer auprès de l'autorité |
| En projet pour les forfaits payants : des enregistrements de flux et des alertes d'anomalie sur les dépôts où la capture est activée | Un SIEM et un SOC 24x7 : aucun connecteur Splunk, Datadog ou Sentinel n'est fourni aujourd'hui |

Deux autres limites. Un fork partage le noyau de l'hôte ; les mises à jour du noyau et du système d'exploitation ne sont donc pas testées ainsi. Et une copie faite pendant que l'application tourne est cohérente comme après un crash, dans le même état qu'après une coupure de courant : la récupération de la base de données au démarrage fait donc partie de ce que l'exercice teste.

Si la réponse à « qui gère le SIEM, le SOC et la déclaration au titre de l'Article 23 » est « personne pour l'instant », cette conversation passe avant tout outillage d'exercice.

## Prochaine étape

Lisez la correspondance article par article dans [NIS2 et DORA](/fr/docs/legal-nis2-dora), puis lancez l'étape 1 de la routine sur un dépôt avec [Tutoriel : les forks](/fr/docs/tutorial-forking). Le point de vue achats se trouve dans l'[article sur la chaîne d'approvisionnement](/fr/blog/nis2-supply-chain-self-hosted), et le point de vue budgétaire dans [la vraie facture](/fr/blog/nis2-the-real-bill).
