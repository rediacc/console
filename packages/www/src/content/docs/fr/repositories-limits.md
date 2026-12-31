---
title: "Limites de ressources d'un dépôt"
description: "Plafonnez la mémoire, le CPU, les E/S disque et le nombre de processus d'un dépôt, et donnez-lui un volume en RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: fr
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limites de ressources d'un dépôt

Un dépôt n'a par défaut aucune limite de mémoire, de CPU ni d'E/S : un dépôt très sollicité peut donc prendre des ressources à l'hôte et à tous les autres dépôts qu'il porte. Une limite plafonne le dépôt dans son ensemble : ses conteneurs, les `up()` et `down()` de son Rediaccfile, et son volume en RAM.

## Définir des limites

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Option | Signification |
|---|---|
| `--memory-max` | Plafond de mémoire (`10G`). Au plafond, un des conteneurs du dépôt est tué par l'OOM et rien en dehors du dépôt ne l'est |
| `--memory-high` | Seuil de limitation sous le plafond, au-delà duquel la mémoire est récupérée plus durement |
| `--cpu-max` | Plafond de CPU en cœurs (`4`, `2.5`) ou en pourcentage (`250%`) |
| `--io-max` | Plafond de disque : tout sous-ensemble de `rbps=`, `wbps=` (octets par seconde), `riops=`, `wiops=` (opérations par seconde) |
| `--pids-max` | Plafond de processus |
| `--ram-volume` | Taille du volume en RAM (voir ci-dessous) |
| `--clear-limits` | Supprimer toutes les limites et le volume en RAM |
| `--force` | Autoriser un plafond de mémoire inférieur à l'usage actuel du dépôt |

- La valeur `max` supprime une seule limite, par exemple `--memory-max max` ou `--io-max wbps=max`.
- Une modification s'applique au dépôt en marche sans redémarrage.
- Lorsque le plafond est atteint, seul le conteneur qui détient le plus gros processus est tué. Les autres conteneurs et tous les autres dépôts continuent de fonctionner.
- `rdc machine status` affiche l'usage de la mémoire par rapport au plafond, les arrêts OOM et le volume en RAM, et nomme chaque dépôt sans plafond de mémoire.

## Qui peut modifier les limites

Les conteneurs du dépôt, son Rediaccfile et ses sessions de terminal ne peuvent ni lire ni modifier ses limites. Un agent IA qui modifie les limites d'un dépôt grand a besoin de `REDIACC_ALLOW_GRAND_REPO`, comme pour une autorisation de chemin. Un fork n'a besoin de rien.

Un fork hérite des limites et du volume en RAM de son parent : un fork d'un dépôt plafonné ne s'exécute donc jamais sans plafond.

## Volume en RAM

`--ram-volume 8G` donne au dépôt un disque en RAM à `.ram` dans son montage. Les conteneurs y lient un chemin comme n'importe quel chemin du dépôt, par exemple `./.ram/data:/var/lib/data`.

Ses pages comptent dans le plafond de mémoire : le plafond doit donc rester supérieur d'au moins 1 Go à la taille du volume. `--memory-max 10G --ram-volume 8G` est accepté, et `--memory-max 8G --ram-volume 8G` est refusé.

| Événement | Ce qui est perdu |
|---|---|
| `repo down --unmount`, redémarrage planifié | Tout ce que `down()` ne sauvegarde pas |
| Plantage, coupure de courant, redémarrage imprévu | Tout depuis le dernier `down()` |
| Sauvegarde ou fork | Le volume ne fait pas partie de l'image. Le `up()` d'un fork restaure depuis la dernière sauvegarde du parent |

Tant que le volume est monté, `up()` et `down()` reçoivent `REDIACC_RAM_DIR`. Le schéma : dans `up()`, restaurez les données sauvegardées dans `$REDIACC_RAM_DIR` uniquement lorsque `$REDIACC_RAM_DIR/.restored` est absent, puis créez ce marqueur. Dans `down()`, arrêtez les services, puis copiez les données vers un répertoire de sauvegarde dans le dépôt.

## Sortie réseau d'un fork

`--egress <policy>` définit ce qu'un fork peut atteindre sur le réseau : `none`, `registry`, `open`, ou une liste d'hôtes séparés par des virgules. Les images d'un fork sont téléchargées par son propre démon Docker, depuis des registres de conteneurs connus, avec toute politique sauf `none`. `--egress-shells bound|exempt` choisit si les shells de terminal et de VS Code suivent cette politique.

Un fork auquel personne n'a donné de politique a `registry` : le fork lui-même n'atteint rien à l'extérieur, et seul son démon Docker télécharge des images. Pour permettre au fork d'appeler l'extérieur, nommez les adresses dont il a besoin : `rdc repo policy set orders:test --egress api.example.com`. Un programme du fork qui interroge lui-même un registre a aussi besoin d'y trouver l'hôte de ce registre. Un fork peut toujours résoudre des noms via les serveurs de noms de sa machine, et il peut lire les métriques de la machine avec un jeton. `--egress none` met aussi fin à la résolution des noms.

Un fork détient les vraies données et les vrais mots de passe de l'application, il importe donc de savoir qui peut ouvrir son réseau :

| Quoi | Une personne devant un terminal | Un agent IA, un script |
|---|---|---|
| Des noms isolés et des adresses isolées pour les conteneurs | Oui | Oui, jusqu'à 16, sauf si une personne a défini `none` |
| Tout Internet (`open`) ou une plage comme `10.0.0.0/8` | Oui | Non |
| Internet pour son propre terminal (`--egress-shells exempt`) | Oui | Oui |
| Laisser tourner les services d'envoi d'e-mails, les planifications et les workers (`--workers run`) | Oui | Non |
| Fermer le réseau, retenir les workers | Oui | Oui |

Un agent peut aussi nommer l'adresse d'un vrai service de messagerie. `rdc repo policy get orders:test` et `rdc machine status <machine>` montrent qui a nommé quelle adresse, et quand.

Un nom doit être celui d'un seul hôte : `com`, `github.io` ou `127.1` sont refusés à un agent. Un nom donné par un agent ouvre au plus 32 adresses publiques, et il est résolu à nouveau toutes les quelques minutes. La politique fonctionne par adresse. Un nom placé derrière une façade partagée, comme un CDN, ouvre aussi les autres sites qui s'y trouvent.

Un fork n'atteint pas non plus le reste de sa propre machine : ni un autre dépôt, ni le routeur, ni un serveur de messagerie de l'hôte. Une application qui appelle son propre nom public, par exemple une page de connexion à `auth-test.example.com`, a besoin de ce nom dans la politique. Si le nom mène à cette machine et qu'un agent l'ait donné, seuls les ports 80 et 443 s'ouvrent. Une machine située derrière son propre routeur (NAT) ne connaît pas son adresse publique : là, tous les ports de cette adresse s'ouvrent. Le fork peut alors utiliser tout ce qu'une application de cette machine propose au public sur le web, la vraie application comprise.

La politique couvre les conteneurs. Le terminal du fork a son propre réglage : `--egress-shells bound`, qui est la valeur par défaut, le maintient sous la même politique. Laissez-le ainsi quand un agent IA travaille dans le fork.

Un conteneur d'un fork utilise `--network host` ou `none`. Les autres réseaux Docker sont refusés tant que son réseau est limité.

## Les workers d'un fork

Un fork retient les services qui envoient des e-mails, exécutent des planifications ou traitent une file d'attente. `renet compose up` les laisse de côté, et Docker refuse tout autre démarrage de l'un d'eux. Si un `up()` a besoin de l'un d'eux, par exemple avec `renet compose exec worker`, il échoue et nomme le service. Une commande à part s'exécute quand même dans l'image d'un worker, comme une migration : `renet compose run worker bin/migrate`. Un service est reconnu de deux façons :

- Il porte le label `rediacc.park`.
- Son nom contient l'un de ces termes comme mot entier : `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Un pluriel ou un nombre après le mot compte aussi, comme dans `mail-worker-2` ou `webhooks`. Il en va de même pour `mail` suivi d'un autre mot, comme dans `mail-sender`. Une partie d'un mot ne compte pas : `micronaut` continue de tourner.

Un service qui n'est pas reconnu n'est pas retenu, même s'il envoie des e-mails de lui-même. Donnez-lui le label `rediacc.park` pour le désigner. Dans l'autre sens, un service qui n'a que le nom d'un worker, comme un courtier de messages appelé `queue`, a besoin du label `rediacc.park: none` pour démarrer.

`rdc repo policy set orders:test --workers run` les laisse tourner dans ce seul fork à partir de son prochain démarrage, et `--workers held` les retient de nouveau. Son réseau reste tel que le dit sa politique : un service d'envoi d'e-mails qui tourne sous `registry` n'atteint donc toujours aucun serveur de messagerie. Seule une personne devant un terminal peut ordonner `run`. La commande refuse un agent IA, un script et `--yes`.

Sur un cluster Kubernetes, le prochain démarrage relance les CronJobs et les workers que Rediacc avait arrêtés. Un CronJob suspendu par quelqu'un d'autre reste suspendu, et la commande le nomme. La politique réseau d'un fork ne couvre pas un cluster : `--egress` n'a aucun effet sur ses pods.

| Ce qui arrive au fork | Sa politique réseau et ses workers |
|---|---|
| Forké de nouveau, ou envoyé par push vers une autre machine | La nouvelle copie démarre avec `registry` et `held` |
| Déplacé avec `rdc repo migrate` | Les deux le suivent. Quand aucune personne n'ordonne le déplacement, les workers restent retenus et un réseau ouvert ne suit pas. Si une personne a défini l'un des deux sur chacune des deux machines, le réglage le plus restrictif compte |
| Promu | L'application est un original et exécute ses workers. Ses anciennes données deviennent un fork avec `registry` et `held` |

## Les forks créés avec une version plus ancienne

Un fork créé avec une version plus ancienne n'a pas encore de politique, et il se peut que quelqu'un travaille avec lui tous les jours. Quand une machine est mise à jour, chaque fork est examiné une fois :

| Le fork à ce moment-là | Ce qui se passe |
|---|---|
| Il tourne | Il reste tel quel : ouvert, avec ses workers |
| Un plantage ou un redémarrage l'a arrêté, et il a le démarrage automatique | La même chose |
| Il est arrêté | Il reçoit `registry` et `held` à son prochain démarrage, qui indique qu'il était ouvert auparavant |
| Il est arrêté, et sa propre licence ou son enregistrement sur la machine indique que c'est une application | Rien, sauf si son image montre qu'il a été copié de l'application. `rdc` le nomme, et pose la question à son prochain démarrage dans un terminal |

Une machine qui redémarre n'examine rien. Un fork qui démarre tout seul s'exécute comme avant jusqu'à ce que `rdc` travaille de nouveau avec cette machine.

Tant qu'une personne n'a pas statué sur un tel fork, `rdc machine status` et `rdc repo list` le nomment. Statuez une fois :

- `rdc repo policy set orders:test --egress open --workers run` le garde ouvert.
- `rdc repo policy set orders:test --egress registry --workers held` le ferme hermétiquement.

## Fork ou application restaurée

Un dépôt créé avec `rdc repo fork` est connu comme étant un fork. Une sauvegarde se présente de la même façon, qu'elle devienne une copie ou l'application elle-même. Une copie démarre limitée, comme un fork, et la sauvegarde d'un fork en devient toujours une. Pour la sauvegarde d'une application, `rdc backup restore` regarde d'abord si l'application est encore sur sa machine :

| L'application est | Dans un terminal | Dans un script |
|---|---|---|
| Encore sur sa machine | La question est posée. Entrée signifie une copie | Une copie, pour que rien n'envoie ses e-mails deux fois |
| Absente de cette machine | La question est posée. Entrée signifie l'application elle-même | L'application elle-même |
| Sur une machine qui ne répond pas | La question est posée. Entrée signifie l'application elle-même | L'application elle-même, avec un avertissement |

`--lineage fork` ou `--lineage original` le dit à l'avance. Quand la machine ne répond pas, la console web demande ce choix, et un agent IA est refusé. Un agent IA ne peut dire que `fork`. L'application elle-même démarre avec un réseau ouvert et avec tous ses workers.

Un dépôt restauré ou téléversé auparavant sous un tag d'une application existante, comme `orders:old`, peut être l'un ou l'autre. Tant que personne n'a dit ce qu'il est, il garde son réseau et ses workers, et chaque démarrage affiche un avertissement. Dites-le une fois :

- `rdc repo policy set orders:old --lineage original` pour une vraie application.
- `rdc repo policy set orders:old --lineage fork` pour une copie.

Seule une personne devant un terminal peut le dire. La commande refuse un agent IA, un script et `--yes`, et ne change alors rien. Le déclarer comme copie permet aussi aux agents IA de le modifier ou de le supprimer comme tout autre fork, c'est pourquoi la commande pose la question avant de le faire.

Avant cela, une personne peut aussi limiter son réseau avec `--egress`. Ce qui a été défini pour un fork reste en vigueur quand une machine perd l'enregistrement qu'elle en avait : un fork qui retenait ses workers continue de les retenir.

`rdc machine status <machine>` montre la politique de chaque fork, si ses workers tournent, et qui l'a décidé et quand. Il nomme chaque dépôt qui attend encore une réponse. Ces règles valent pour ce qui est ordonné par `rdc`. Quiconque est root sur la machine n'est pas lié par elles : l'accès root ne doit donc appartenir qu'aux personnes autorisées à prendre cette décision.

## Voir aussi

- [Dépôts](/fr/docs/repositories)
- [Stockage et dimensionnement](/fr/docs/repositories-storage)
- [Services](/fr/docs/services)
