---
title: "Java4Shell : le CPU était concerné, le serveur n'avait pas de Java. Qualifier l'exposition avant de patcher."
description: "CVE-2026-114938 exige un CPU AVX-512 VBMI et un JDK affecté. Vérifier chaque condition préalable a transformé une urgence de minuit en une simple vérification en lecture seule, sans rien à patcher ni à forker."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: fr
audience: "Les équipes qui font tourner des conteneurs sur leurs propres serveurs et trient les CVE critiques dans l'urgence"
readerProblem: "Un avis critique dont la première condition préalable correspond ressemble à une urgence, et tout patcher en pleine nuit comporte ses propres risques."
benefit: "Vérifier chaque condition préalable avant de toucher à quoi que ce soit, pour que l'équipe patche ce qui est exposé et laisse le reste tranquille."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **En bref.** Quand une CVE critique tombe, la première condition préalable qui correspond a tendance à dicter la réponse, et l'équipe finit par patcher en pleine nuit. Pour Java4Shell, le CPU de notre serveur était concerné, mais une sonde lancée sur les 43 conteneurs en fonctionnement n'a trouvé aucune trace de Java : la bonne réponse était donc de ne rien changer en production.
>
> - La vérification du CPU disait **exposé**.
> - La vérification de l'environnement d'exécution a trouvé **0 runtime Java sur 43 conteneurs**, résultat confirmé par une sonde témoin qui, elle, a bien trouvé ce qu'elle devait trouver.
> - Rien de vulnérable sur le serveur, donc **rien à patcher et rien à forker**.

## Le problème

Le 17 novembre, des chercheurs ont publié **Java4Shell** (CVE-2026-114938), et Oracle comme OpenJDK ont livré des correctifs le jour même. Le bogue est une écriture hors limites dans le tas, au sein du décodeur Base64 compilé par le JIT d'OpenJDK. Un attaquant distant sans compte peut le transformer en corruption mémoire et, avec la bonne application, en exécution de code.

Les détails qui comptent pour le tri :

- **Affectés :** OpenJDK 17.0.6 et suivants, 21, 25 et 27, avant les versions corrigées. Java 8 et Java 11 standard ne sont pas affectés.
- **Corrigés :** 17.0.21.1, 21.0.13.1, 25.0.5.1 et 27.0.1.1. Un runtime qui affiche `17.0.21` sans le `.1` reste vulnérable.
- **Conditions préalables :** un CPU x86-64 avec AVX-512 VBMI, un JIT ayant déjà compilé le décodeur, et un chemin applicatif qui décode du Base64 provenant d'une entrée non fiable. ARM n'est pas affecté.
- **Score :** 9,2 en CVSS 4.0. Une preuve de concept est publique.
- **Atténuation :** démarrer la JVM avec `-XX:-UseBASE64Intrinsics`.

Une condition matérielle est la plus facile à vérifier, et la plus tentante pour s'arrêter là. Si le CPU est concerné, le réflexe est de « patcher tout ce qui est Java ce soir », et une mise à jour précipitée en pleine nuit est un risque en soi.

## Ce qui change

- **Chaque condition préalable est vérifiée.** La chaîne se rompt au premier maillon qui échoue, pas au premier qui correspond.
- **Un résultat vide passe par un témoin.** Une sonde qui ne trouve rien n'est crue qu'après avoir trouvé, avec la même méthode, quelque chose qu'elle devait trouver.
- **La production ne change que si quelque chose est exposé.** Quand le composant vulnérable est absent, le travail reste en lecture seule. Un fork est l'étape de sécurité avant un changement ; sans changement, il n'y a rien à forker.

## À quoi cela ressemble

![Les trois conditions préalables : le CPU est concerné, la vérification du JDK échoue, donc le chemin d'entrée n'est jamais atteint](/img/blog-java4shell-preconditions.svg)

### 1. Le CPU est-il concerné ?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

Les quatre indicateurs sont présents. Sur ce seul critère, le serveur semblait exposé.

### 2. Y a-t-il du Java à patcher ?

Le deuxième maillon est un JDK affecté. Nous avons interrogé les conteneurs de chaque dépôt, un dépôt à la fois, via `rdc term connect <repo>` :

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

La recherche de `libjvm.so` repère les JVM embarquées dans un dossier applicatif et absentes du `PATH`, ce qui est la façon dont certains produits livrent leur JDK. Le résultat était vide dans les 43 conteneurs en fonctionnement. L'hôte n'avait pas de Java non plus, et les dépôts arrêtés ne contenaient aucune image Java.

### 3. Prouver le résultat vide

La même boucle a été relancée en cherchant `python3`, que certains conteneurs embarquaient à notre connaissance. Elle a trouvé Python partout où il devait être. La sonde fonctionne ; le serveur n'avait tout simplement pas de Java.

### 4. Pour les équipes qui font tourner du Java : tags épinglés contre tags flottants

![Épinglé contre flottant : l'image Elasticsearch épinglée a gardé un JDK de 2023, les tags flottants ont été reconstruits avec le correctif](/img/blog-java4shell-pinned-vs-floating.svg)

Les images publiques montrent pourquoi le tag compte. Trois jours après le correctif, les images sur des tags majeurs flottants (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) avaient été reconstruites avec des JDK corrigés. Un épinglage exact comme `elasticsearch:8.11.0` embarque toujours le JDK 21.0.1 avec lequel il a été construit en novembre 2023, et aucune reconstruction de ce tag n'y changera rien.

Les épinglages exacts restent le bon choix pour les applications qu'une équipe met à jour délibérément, car ils rendent visible la version en fonctionnement. Mais la règle a besoin d'un second volet : chaque épinglage doit avoir une alerte qui le signale quand il prend du retard.

Tant qu'il n'existe pas de version corrigée d'un produit épinglé, l'option de la JVM est l'atténuation officielle. Pour Elasticsearch, cela tient en un mot de plus dans `ES_JAVA_OPTS` :

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![Ce que change l'option : le JIT conserve le décodeur Java classique au lieu de l'intrinsèque AVX-512](/img/blog-java4shell-intrinsic-flag.svg)

Une option dans un fichier compose n'est qu'une affirmation tant que la JVM en fonctionnement ne l'a pas confirmée. Un nœud démarré avec ces options listait bien l'option parmi ses arguments JVM :

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Preuves

Mesures réalisées sur notre propre serveur de production le 20 novembre :

| Vérification | Résultat |
|---|---|
| Indicateurs CPU requis par le bogue | 4 sur 4 présents |
| Conteneurs en fonctionnement sondés | 43 |
| Runtimes Java trouvés | 0 |
| Sonde témoin pour `python3` | Trouvé là où attendu |
| Modifications apportées à la production | Aucune |

Le travail a été piloté par un agent IA (Claude Code) via `rdc`, avec un accès accordé par l'opérateur avant le début de la session. Chaque étape sur le serveur était une lecture.

## Limites

- **Ce serveur n'avait pas de Java ; d'autres en auront.** Le résultat s'applique au serveur sondé. Une équipe avec des charges de travail Java a besoin du correctif ou de l'option d'atténuation.
- **Une sonde ne voit que ce qu'elle cherche.** Les vérifications ci-dessus couvrent `java` dans le `PATH` et les fichiers `libjvm.so` embarqués. Un runtime sous un autre nom demande sa propre recherche.
- **L'atténuation est temporaire.** Retirez l'option une fois la version corrigée de l'éditeur déployée.
- **L'alternative `-XX:UseAVX=2` est plus large.** Elle désactive toutes les accélérations AVX-512, et une JVM ARM refuse de démarrer avec elle ; c'est pourquoi l'option plus ciblée est le meilleur choix par défaut.

## Prochaine étape

Rediacc mène ce type de vérification d'exposition par équipe et par dépôt ; le [guide des avis de sécurité](/fr/docs/security-advisories) montre comment un dossier passe de l'avis au verdict.
