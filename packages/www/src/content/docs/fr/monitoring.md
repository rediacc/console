---
title: "Supervision"
description: "Vérifiez la santé des machines et des dépôts, les conteneurs, les services et le stockage, et lancez des diagnostics depuis la CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: fr
sourceHash: "a9d0d8c631051be2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Supervision

La CLI rapporte la santé d'une machine, de ses dépôts, de ses conteneurs et de ses services, ainsi que de l'environnement local. Chaque contrôle est en lecture seule et renvoie un code de sortie : les mêmes commandes fonctionnent donc à la main et en CI.

## Santé d'une machine

```bash
rdc machine health server-1
```

Le rapport couvre les ressources système, les conteneurs, les services systemd, la santé des disques, les montages et l'usage des dépôts, les sauvegardes, les licences, les processus obsolètes de l'agent Rediacc, la santé des dépôts et les certificats du proxy. Chaque constat a un code, une gravité (`info`, `warning`, `error` ou `critical`), un sujet et un détail. Les constats qui ont une correction sûre portent aussi un `fix`.

| Code de sortie | Signification |
|---|---|
| `0` | Aucun constat |
| `1` | Avertissement |
| `2` | Erreur |
| `3` | Critique : un disque défaillant, ou un conteneur ou un service en boucle de redémarrage |

Ajoutez `--output json` pour le rapport complet, avec `findings` et une entrée `repo_health` par dépôt.

Les certificats à moins de 21 jours de l'expiration déclenchent `cert.expiry.near` (un avertissement, une erreur sous 7 jours). Le proxy renouvelle 30 jours à l'avance : une alerte signifie donc que le renouvellement échoue depuis des jours. `acme.challenge.cname-shared` signale des enregistrements DNS qui font entrer les renouvellements en collision. Les deux se corrigent avec la [réparation](/fr/docs/monitoring-repair).

## Santé d'un dépôt

Un Rediaccfile peut définir une fonction `health()` : la sortie `0` est ok, `1` un avertissement et `2` une erreur ([Services](/fr/docs/services)).

```bash
rdc repo health my-app@server-1
```

Un dépôt sans contrôle `health()` affiche **no check** et se termine avec `0` ; il n'est jamais déclaré sain. Un contrôle qui expire, est tué ou ne peut pas joindre la machine est une erreur. `rdc machine health` exécute le contrôle de chaque dépôt monté et reporte le pire niveau dans son propre code de sortie.

## Conteneurs, services et dépôts

`rdc machine status` prend une option par vue. Chaque vue accepte `--output json`.

| Commande | Affiche |
|---|---|
| `rdc machine status server-1` | Hôte, mémoire, disque, datastore et vue d'ensemble par dépôt |
| `rdc machine status server-1 --containers` | État des conteneurs, santé, CPU, mémoire et dépôt propriétaire |
| `rdc machine status server-1 --services` | Unités systemd, état et nombre de redémarrages |
| `rdc machine status server-1 --repositories` | Taille, état de montage, daemon Docker, conteneurs et usage disque |

`--health-check` ajoute des contrôles actifs des conteneurs. `--stability-check` signale les unités en échec et celles qui ont plus de 3 redémarrages. `--search <text>` filtre les dépôts par nom ou chemin de montage.

## Santé du stockage

`rdc machine status server-1 --storage-health` rapporte le quota, l'allocation, les données uniques et partagées, et l'espace récupérable par dépôt, plus un résumé du pool. Voir [Santé du stockage et scrub](/fr/docs/monitoring-storage).

## Réparation

`rdc machine repair` applique les corrections sûres pour les constats de santé et revérifie. Les classes, les fenêtres de maintenance, la réparation des dépôts et l'ancre ACME sont décrits dans [Réparation](/fr/docs/monitoring-repair).

## Diagnostics

```bash
rdc doctor
```

`rdc doctor` vérifie la CLI, Node.js, l'agent Rediacc, Docker, la configuration active, la clé SSH et la prise en charge des machines virtuelles locales. Chaque contrôle indique OK, Warning ou Error, et le code de sortie est `0`, `1` ou `2` en conséquence. Lancez-le en premier lorsque quelque chose échoue.

## Disponibilité des services pendant les déploiements

Pendant `repo up`, les services que Docker déclare sains sont crus immédiatement. Les autres services HTTP sont sondés en TCP pendant 15 secondes au plus. Un [contrôle de santé Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) sur les services à démarrage lent donne aux déploiements un signal clair de disponibilité.

## Voir aussi

- [Supervision : réparation](/fr/docs/monitoring-repair)
- [Supervision : santé du stockage et scrub](/fr/docs/monitoring-storage)
- [Dépannage](/fr/docs/troubleshooting)
- [Services](/fr/docs/services)
- [Intégration SIEM](/fr/docs/siem-integration)
