---
title: "nginx2root et les RCE PHP : patcher un serveur de production en une soirée, en commençant par un fork"
description: "Deux versions de sécurité critiques en deux jours. Sur 43 conteneurs, 6 étaient réellement exposés. La mise à jour risquée a été répétée sur une copie avec des données réelles, et la production a été patchée le soir même."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: fr
audience: "Les équipes qui hébergent leurs propres applications web et doivent patcher vite quand une CVE critique tombe"
readerProblem: "Un avis critique transforme chaque conteneur en urgence, et la mise à jour la plus risquée doit être testée sur des données que personne ne peut se permettre de casser."
benefit: "Patcher d'abord les conteneurs réellement exposés, et répéter la mise à jour risquée sur une copie complète de la production avant que celle-ci ne change."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
sourceHash: "36e9d58066f15650"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **En bref.** Quand nginx et PHP ont tous deux publié des correctifs critiques la même semaine, une équipe qui héberge ses propres applications web s'est retrouvée face à une liste de 43 conteneurs et une seule soirée. Distinguer le vulnérable de l'exposé a réduit l'urgence à 6 conteneurs, la mise à jour la plus risquée a d'abord été répétée sur une copie complète de la production, et tout a été patché le soir même sans perte de données.
>
> - **43 conteneurs** vérifiés en quelques minutes, en demandant à chacun ce qu'il fait tourner.
> - **13** utilisaient une ancienne version. Seuls **6** étaient accessibles à un attaquant.
> - La mise à jour la plus risquée, huit versions de migrations de base de données, a d'abord tourné sur une **copie avec des données réelles**.
> - Un disque saturé en plein téléchargement a été agrandi à chaud en **3,9 secondes**, l'application continuant de servir.

## Le problème

Le 18 novembre, nginx a publié des correctifs pour **nginx2root** (CVE-2026-123007 et quatre autres failles d'exécution de code à distance de la même famille). La faille principale se trouve dans le contrôle de flux HTTP/2, obtient 9,2 en CVSS 4.0 et touche nginx de 1.9.5 à 1.31.8 avec HTTP/2 activé. Les autres nécessitent HTTP/3 derrière un proxy, le proxy mail ou le résolveur utilisé avec `mirror`. Une preuve de concept publique est apparue le jour même.

Le 19 novembre, PHP a publié 8.5.13, 8.4.28, 8.3.37 et 8.2.36. Les pires failles, dans la gestion des sessions et le cache des fuseaux horaires, peuvent aboutir à une exécution de code. Un second groupe ne concerne que PHP-FPM.

Deux avis en deux jours sur un serveur hébergeant de nombreuses applications, c'est un piège bien connu. Chaque conteneur avec nginx ou PHP ressemble à une urgence, et la mise à jour la plus risquée est celle qui laisse le moins de temps pour tester.

## Ce qui change

- **Trier selon l'exposition, pas selon la version.** Vulnérable signifie que le code contient la faille. Exposé signifie qu'un attaquant peut l'atteindre. Seuls les conteneurs exposés sont au programme de ce soir.
- **Une répétition sur des données réelles.** Un fork est une copie complète d'une application avec ses données, créée en quelques secondes et isolée de la production. Une mise à jour risquée y tourne d'abord ; la production ne voit que des étapes qui ont déjà fonctionné.
- **Un point de retour avant chaque changement.** Un fork pris juste avant la mise à jour est le chemin du retour si elle tourne mal.

## À quoi cela ressemble

### 1. Demander à chaque conteneur ce qu'il fait tourner

Les tags d'image ne disent pas quelle version de PHP se trouve à l'intérieur, et un paquet de distribution peut afficher la même version de nginx avant et après un correctif de sécurité. Chaque conteneur en fonctionnement a donc été interrogé directement, un dépôt à la fois :

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Entonnoir de tri : 43 conteneurs, 13 avec nginx ou PHP, 13 sur une ancienne version, 6 exposés](/img/blog-cve-triage-funnel.svg)

13 conteneurs contenaient nginx ou PHP, et tous les 13 étaient antérieurs au correctif. Cela ressemblait à 13 urgences.

### 2. Séparer le vulnérable de l'exposé

![Chemin du trafic : les visiteurs passent en HTTPS et HTTP/2 jusqu'au reverse proxy, qui transmet du HTTP/1.1 simple à chaque application](/img/blog-cve-traffic-path.svg)

Le reverse proxy placé devant les applications termine TLS et HTTP/2 et parle à chaque application en HTTP/1.1 simple. Les configurations nginx à l'intérieur des applications n'avaient ni HTTP/2, ni HTTP/3, ni `mirror`, ni proxy mail : nginx2root n'avait donc aucune porte d'entrée. Ces conteneurs sont passés en « à patcher cette semaine ».

Les failles PHP, elles, voyagent dans des requêtes web ordinaires. Trois applications web publiques faisaient tourner PHP comme module Apache, étaient exposées à Internet et avaient une version corrective de retard. Leurs 6 conteneurs sont passés en premier. Comme aucune n'utilisait PHP-FPM, les failles propres à FPM ne s'appliquaient pas.

### 3. Trouver le correctif officiel

Les articles en ligne se contredisaient sur les images corrigées. Le registre tranche la question : les images officielles basées sur PHP inscrivent `PHP_VERSION` dans leur configuration d'image, que l'on peut lire sans télécharger l'image. Pour un correctif livré sous forme de paquet de distribution, le build du paquet à l'intérieur de l'image est la seule réponse fiable (`dpkg-query -W nginx`), car la chaîne de version ne change pas.

### 4. Répéter la mise à jour risquée sur un fork

Les petites versions correctives présentaient peu de risque. Une application, le système `accounting`, nécessitait un saut de huit versions avec des migrations de base de données sur de vraies données financières. Celle-là a eu droit à une répétition :

![Déploiement par fork d'abord : point de retour, fork de test, mise à jour et vérification, puis production](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Avant de démarrer le fork, son planificateur et ses files de tâches ont été désactivés dans le fichier compose, pour qu'une copie de données réelles ne puisse pas envoyer de vrais e-mails à de vrais clients. Le fork a ensuite exécuté la mise à jour complète : les migrations se sont terminées proprement, le point de contrôle de santé a répondu et la page de connexion s'est chargée sur l'URL propre au fork. La nouvelle image s'est aussi révélée embarquer le paquet nginx corrigé, la seule question à laquelle les notes de version ne répondaient pas.

Si l'image avait encore embarqué l'ancien paquet, le plan était de supprimer le fork et d'attendre le build suivant, sans jamais redémarrer la production pour une mise à jour qui ne corrigeait rien.

### 5. La production, une application à la fois

Chaque application a suivi la même routine : forker un point de retour, épingler le tag corrigé exact, tirer l'image, déployer avec `rdc repo up <app> -y`, exécuter l'étape de mise à jour propre à l'application, puis vérifier depuis l'intérieur (versions, migrations) et depuis l'extérieur (l'URL publique).

Quand le téléchargement d'une image a échoué avec `no space left on device`, le dépôt a été agrandi pendant que l'application continuait de servir :

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Preuves

Mesures réalisées sur notre propre serveur de production le 20 novembre :

| Mesure | Résultat |
|---|---|
| Conteneurs vérifiés | 43 |
| Avec une ancienne version de nginx ou PHP | 13 |
| Réellement exposés | 6 |
| Applications patchées dans la soirée | 4 |
| Délai avant le redémarrage des conteneurs de chaque application | 6 à 66 s |
| Agrandissement à chaud du dépôt, de 8 Go à 12 Go | 3,9 s |
| Conteneurs en fonctionnement sans contrôle de santé en échec ensuite | 43 sur 43 |

L'ensemble de l'opération, de la lecture des avis à la dernière vérification, a été piloté par un agent IA (Claude Code) travaillant via `rdc`, avec un accès à la production accordé par l'opérateur avant le début de la session. L'agent a expérimenté sur des copies ; la production n'a vu que des étapes qui avaient déjà fonctionné.

## Limites

- **Les points de retour n'ont jamais été testés.** Chaque mise à jour a fonctionné, si bien que les forks pris avant chaque changement n'ont jamais été restaurés. Un retour arrière jamais répété est un plan, pas une garantie.
- **Les copies d'applications en fonctionnement sont cohérentes comme après un crash.** Un fork pris pendant qu'une application tourne conserve le même état qu'après une coupure de courant. Les bases de données s'en remettent, mais un arrêt propre au préalable donne une copie plus nette.
- **Un fork permet de répéter le logiciel, pas le noyau.** Les forks partagent le noyau de l'hôte ; une mise à jour du noyau ou du système d'exploitation ne peut donc pas être testée ainsi.
- **Le tri dépend du chemin réseau.** Le verdict « non exposé » tenait parce que HTTP/2 s'arrêtait au proxy. Une autre configuration demande sa propre vérification.
- **Les tags flottants masquent les images périmées.** `docker compose up -d` ne tire pas une image qu'il possède déjà ; un tag flottant peut donc pointer vers le correctif pendant que le serveur garde l'ancienne image. Épingler des tags exacts rend visible la version en fonctionnement.

## Prochaine étape

La routine du fork d'abord commence par le [tutoriel sur les forks](/fr/docs/tutorial-forking) : un fork, une mise à jour, une comparaison.
