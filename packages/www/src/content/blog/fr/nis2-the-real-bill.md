---
title: "Ce que les acheteurs nous ont dit lors du premier cycle d'audit NIS2"
description: "Les entités NIS2 de taille intermédiaire paient souvent cinq outils qui se recoupent et ne peuvent toujours pas montrer de test de correctif ou de reprise sur la production actuelle. Une carte des postes qu'un seul plan de contrôle auto-hébergé peut remplacer, et de ceux qui restent au budget."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: fr
audience: "Les DAF, RSSI et acheteurs d'entités NIS2 de taille intermédiaire qui renouvellent des contrats de sauvegarde, de reprise après sinistre, de données de test ou de conformité."
readerProblem: "Le budget conformité paie cinq outils qui se recoupent, trois contrats et deux journaux d'audit, et les lacunes sur lesquelles un auditeur s'interroge restent ouvertes."
benefit: "Sauvegarde, reprise après sinistre, copies de production pour les tests et restauration dans un seul produit auto-hébergé, avec moins d'entrées au registre, et une liste claire de ce qui reste au budget."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
sourceHash: "c4870fd87350c849"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> **En bref.** Les entités NIS2 de taille intermédiaire paient souvent cinq outils de sécurité et de données qui se recoupent, et ne peuvent toujours pas montrer à un auditeur un test de correctif ou de reprise sur la production actuelle. Remplacer la partie plan de données de cette pile par un seul produit auto-hébergé supprime jusqu'à quatre postes budgétaires et leurs entrées au registre, tandis que les coûts de GRC, de certification, de formation, de test d'intrusion et de SOC demeurent.
>
> - **Pour qui :** les DAF, RSSI et acheteurs qui renégocient des contrats de sauvegarde, de reprise après sinistre, de données de test ou de conformité.
> - **Le problème :** sauvegarde, reprise après sinistre, données de test, tests d'intrusion et GRC sont achetés séparément, se recoupent et laissent les mêmes lacunes ouvertes.
> - **Le résultat :** un seul produit pour la sauvegarde, la reprise après sinistre, les copies de production et la restauration, une seule entrée au registre pour lui, et une liste claire de ce qui reste au budget.
> - **Un chiffre :** un dépôt de production de 128 Go a été copié en 7,2 secondes de bout en bout lors de [notre test PocketOS](/fr/blog/i-tested-rediacc-against-the-pocketos-incident), et c'est ce qui rend abordables des tests hebdomadaires sur des données réelles.

## Le problème

En décembre 2025, le BSI allemand a adressé 47 mises en demeure à des entités qu'il estimait concernées par NIS2 mais non enregistrées, et l'ANSSI en France comme l'ACN en Italie ont lancé des démarches similaires. La première vague d'entités de taille intermédiaire a abordé son premier cycle d'audit NIS2 avec une pile de sécurité achetée avant que NIS2 n'apparaisse dans la moindre présentation.

### Le chiffre global

L'étude de Frontier Economics réalisée en 2024 pour la Commission européenne estimait le coût annuel direct de la conformité NIS2 dans l'UE à 31,2 milliards d'euros, répartis sur environ 160 000 entités. Par organisation, cela représente entre 150 000 et 250 000 euros, l'écart dépendant du secteur et de la taille. Environ 35 à 45 % vont à l'outillage ; le personnel, la formation, la certification et l'audit absorbent l'essentiel du reste. Aucun éditeur d'outils ne réduit la part liée au personnel et à la certification : un argumentaire qui promet de diviser par deux le coût de NIS2 ne fait généralement le calcul que sur la ligne outillage.

### La pile à cinq outils

Une pile typique d'entreprise de taille intermédiaire compte cinq catégories. Fourchettes annuelles habituelles pour ce segment :

1. **Sauvegarde.** 15 000 à 60 000 euros. Généralement le plus ancien poste budgétaire.
2. **Site de reprise ou reprise après sinistre en tant que service.** 8 000 à 35 000 euros. Rarement testé ; le runbook relève plus de l'espoir que de l'habitude.
3. **Données de test ou masquage.** 25 000 à 90 000 euros pour des outils sous licence. Beaucoup d'équipes s'en passent et s'appuient sur la préproduction.
4. **Tests d'intrusion.** 15 000 à 80 000 euros, autonomes ou menés par des humains. La plupart des équipes testent une ou deux fois par an.
5. **Plateforme GRC.** 12 000 à 60 000 euros, pour le registre des fournisseurs, l'attestation des contrôles et la collecte de preuves.

Les cinq contrats communiquent rarement entre eux. Les journaux d'audit sont séparés, les plans de sortie sont rédigés séparément, et les revues fournisseurs sont menées par des personnes différentes.

### Où cela se recoupe, et où cela laisse des lacunes

La sauvegarde recoupe la reprise après sinistre (la plupart des éditeurs de sauvegarde vendent de la reprise) et les données de test (les fonctions de montage instantané couvrent une partie du besoin). Les tests d'intrusion et les tests autonomes sont vendus à la fois comme alternatives et comme compléments. La GRC s'intègre à tout, avec une profondeur variable, ce qui pose la question de savoir quelle preuve fait foi.

Les lacunes comptent davantage, car ce sont elles que NIS2 met au jour :

- **La validation des correctifs sur des données de production réelles.** Les outils de sauvegarde testent sur une sauvegarde restaurée ; les outils de masquage perdent la configuration ; les tests d'intrusion visent généralement la préproduction.
- **Des preuves d'efficacité continues.** L'Article 21(2)(f) attend plus qu'un test annuel, et aucune des cinq catégories ne produit de preuves hebdomadaires par défaut (voir [l'efficacité continue](/fr/blog/nis2-effectiveness-without-theatre)).
- **L'inflation du registre.** Chaque fournisseur apporte son propre DPA, ses sous-traitants et son plan de sortie (voir l'[article sur la chaîne d'approvisionnement](/fr/blog/nis2-supply-chain-self-hosted)).
- **Les notifications de l'Article 23.** Les rapports à 24 heures, 72 heures et un mois exigent un SIEM, un SOC et une personne qui sait faire la déclaration.

## Ce qui change

Rediacc couvre les catégories du plan de données avec un seul produit qui tourne sur les propres serveurs du client :

- **Sauvegarde.** Des snapshots planifiés, à chaud ou à froid, vers une deuxième machine ou vers un stockage hébergé par Rediacc qui ne reçoit que des données chiffrées. Après le premier passage, seules les données modifiées sont envoyées, et la rétention se règle par dépôt ([Sauvegarde et restauration](/fr/docs/backup-restore)).
- **Reprise après sinistre.** Les mêmes sauvegardes se restaurent sur n'importe quelle machine dotée d'un Linux pris en charge et accessible en SSH, et `rdc repo migrate orders --to spare` déplace un dépôt d'une machine à l'autre. Le site de reprise peut être un autre serveur loué ou une baie sur site, sans cloud de fournisseur de reprise sur le chemin des données ([Stratégie de sauvegarde croisée](/fr/docs/cross-backup)).
- **Des copies de production pour les tests.** Un fork est une copie complète d'un dépôt (données, configurations, conteneurs) créée en quelques secondes et isolée de l'original ([Mises à jour sans risque](/fr/docs/risk-free-upgrades)).
- **Une restauration prouvée.** `rdc backup verify orders --restore-test` restaure un snapshot sous un nom jetable et le compare : la preuve est une restauration qui a fonctionné, pas un fichier qui a été envoyé ([Vérifier et réparer les sauvegardes](/fr/docs/backup-restore-verify)).

Cela fait quatre catégories (sauvegarde, reprise après sinistre, données de test, restauration instantanée) sous une seule licence, avec un seul ensemble de décisions de mise à jour et une seule entrée au registre.

## À quoi cela ressemble

Un scénario d'illustration. L'entreprise et tous les chiffres sont fictifs, pour montrer la forme du changement, et non des résultats mesurés : un industriel de 250 salariés classé entité importante, une production sur 4 à 6 serveurs, une équipe sécurité de trois personnes.

**Avant :**

- Licence de sauvegarde, 24 000 euros par an
- Reprise après sinistre en tant que service chez le même éditeur, 12 000 euros par an
- Un script maison de dump et de copie pour les données de test, gratuit en licence mais qui coûte une demi-journée d'ingénieur toutes les deux semaines
- Test d'intrusion annuel, 22 000 euros
- Plateforme GRC, 18 000 euros par an

**Après :**

- Un abonnement Rediacc pour les charges de travail auto-hébergées (les forfaits figurent sur la [page des tarifs](/fr/pricing))
- Les serveurs IaaS existants pour le site principal et le site secondaire, déjà au budget
- Le test d'intrusion et la plateforme GRC restent inchangés
- Le script de données de test est abandonné, et la demi-journée bimensuelle de l'ingénieur passe à un exercice hebdomadaire sur une copie fraîche de la production

Dans ce scénario, la section plan de données du registre des fournisseurs passe de cinq entrées à deux (la licence logicielle et le fournisseur IaaS), et la reprise passe d'un test annuel à des restaurations hebdomadaires marquées `proven`. Chaque ensemble de contrats est différent ; l'exercice mérite d'être fait sur les vrais contrats avant toute décision.

## Preuves

- **Vitesse de copie :** 7,2 secondes de bout en bout pour un dépôt de production de 128 Go ([test PocketOS](/fr/blog/i-tested-rediacc-against-the-pocketos-incident)). Le matériel et l'organisation des données font varier ce chiffre.
- **Preuve de restauration :** l'état `proven` n'est attribué que par une vérification qui a ouvert du contenu réel avec la phrase secrète ([Vérifier et réparer les sauvegardes](/fr/docs/backup-restore-verify)).
- **Couverture par article :** la correspondance publique de ce que fait Rediacc pour chaque article de NIS2 et de DORA se trouve dans [NIS2 et DORA](/fr/docs/legal-nis2-dora).

## Limites

La colonne de droite est plus longue que celle de gauche. C'est la forme honnête de ce que coûte NIS2.

| Supprimé grâce à Rediacc | Toujours au budget, poste par poste |
|---|---|
| Licence de l'éditeur de sauvegarde | Plateforme GRC pour le registre des fournisseurs, l'attestation des contrôles, la collecte de preuves et l'accompagnement des audits SOC 2 ou ISO 27001 |
| Contrat de site de reprise ou de reprise après sinistre en tant que service | Audits de certification (ISO 27001, SOC 2, BSI C5) ; Rediacc lui-même n'est pas encore certifié |
| Licence de données de test ou de masquage | Formation et sensibilisation du personnel (Article 21(2)(g)) |
| Licence de restauration instantanée chez l'éditeur de sauvegarde | MFA à l'échelle de l'entreprise ; Rediacc propose une 2FA par application d'authentification pour son propre portail, pas une plateforme de MFA d'entreprise |
| | Tests d'intrusion ; Rediacc fournit l'environnement cible, pas les tests |
| | SIEM et SOC pour l'Article 23 ; sur les forfaits payants, Rediacc ajoute une chronologie d'incident (les enregistrements de flux et les brouillons signés des rapports successifs sont en projet), pas la couche opérationnelle de notification |
| | Le fournisseur IaaS ; Rediacc tourne sur l'infrastructure, pas à sa place |
| | Les personnes qui pilotent le programme |

Le masquage n'est pas non plus remplacé lorsqu'une équipe a besoin de données anonymisées pour des développeurs situés hors du périmètre de confiance de la production : un fork est une copie de la production, avec les données de la production. Un acheteur qui conclut que Rediacc remplace la plateforme GRC décevra l'auditeur ; les deux ne font pas le même travail.

## Prochaine étape

Listez les trois plus gros postes de sécurité et d'infrastructure de l'an dernier, rattachez-les aux cinq catégories ci-dessus, et vérifiez lesquels, parmi ceux du plan de données, seraient couverts par [Sauvegarde et restauration](/fr/docs/backup-restore) et [Stratégie de sauvegarde croisée](/fr/docs/cross-backup). Les conditions commerciales figurent dans [Abonnement et licences](/fr/docs/subscription-licensing).
