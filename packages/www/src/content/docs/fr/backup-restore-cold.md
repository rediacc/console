---
title: "Instantanés à froid"
description: "Arrêtez un dépôt autour du gel pour que l'image stockée soit cohérente au niveau applicatif, et ce qu'une exécution à froid refuse."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: fr
sourceHash: "2836918c2216fdac"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Instantanés à froid

Un instantané à chaud est cohérent après plantage : c'est l'état après une coupure de courant, sans interruption de service. La plupart des bases de données et des files de messages s'en remettent. Un instantané à froid arrête les conteneurs du dépôt avant le gel, de sorte que l'application ouvre l'image sans devoir d'abord récupérer. Le froid échange une courte interruption contre cette garantie.

```bash
rdc backup snapshot my-app --cold
```

## Ce que fait une exécution à froid

Pour chaque dépôt sélectionné :

1. Arrêter ses conteneurs via le hook `down()` du Rediaccfile.
2. Vider le dépôt sur le disque.
3. Confirmer que les conteneurs se sont arrêtés.
4. Prendre une copie instantanée du dépôt à cet instant précis.
5. Redémarrer les conteneurs.

Le téléversement ne commence qu'une fois tous les dépôts remis en service. L'interruption correspond à l'arrêt et au redémarrage, et elle ne croît pas avec la taille du dépôt, car la copie prend le même instant quelle que soit la taille. Un dépôt sans conteneur en cours d'exécution est capturé sans interruption.

Arrêt et redémarrage typiques par dépôt : 5 à 15 s pour un petit, 20 à 45 s pour une application web avec cache, 60 à 120 s pour une base de données avec files et messagerie. Les dépôts redémarrent simultanément, la durée réelle de l'exécution dépend donc de l'hôte.

## Ce qu'une exécution à froid refuse

Une exécution à froid n'est jamais rétrogradée silencieusement en exécution à chaud.

- **Conteneurs qui ne se sont pas arrêtés.** Le dépôt est refusé. Ne pas pouvoir confirmer compte comme non arrêté.
- **Licence illisible.** Un tel dépôt est ignoré sans être arrêté. Si aucune n'est lisible, l'exécution est refusée avant que quoi que ce soit s'arrête.
- **Une seconde exécution à froid sur le même datastore.** Un verrou occupé la refuse d'emblée.

Si une exécution est interrompue alors que des conteneurs sont arrêtés, ils sont redémarrés avant sa sortie, et la reprise de la machine les redémarre si l'exécution a disparu.

## Vérifier le résultat

Si `up()` échoue après l'instantané, les conteneurs sont redémarrés directement et un chien de garde continue d'essayer jusqu'à ce qu'ils tournent, quelle que soit leur politique de redémarrage.

1. Exécutez `rdc machine status <machine> --containers` et comparez avec l'ensemble attendu.
2. Lisez la dernière ligne de journal de l'exécution, `Cold backup: post-snapshot restart summary`. Un `failed_repos` non vide nomme les dépôts à inspecter.

## Planifications qui se chevauchent

Une exécution qui dépasse l'intervalle de sa planification n'en met pas une autre en file. Les déclenchements du minuteur pendant l'exécution sont abandonnés, sans alarme ni rattrapage, et `Persistent=true` ne les rejoue pas. Consultez `systemctl show <unit> -p ActiveEnterTimestamp` pour un service qui s'active depuis plus longtemps que prévu. Pour exécuter chaque cycle, utilisez `OnUnitInactiveSec` au lieu de `OnCalendar` : chaque exécution démarre après la fin de la précédente et l'heure du jour dérive.

## Choisir entre chaud et froid

| | Chaud | Froid |
|---|-----|------|
| Cohérence | Cohérent après plantage | Cohérent au niveau applicatif |
| Interruption | Aucune | Arrêt et redémarrage par dépôt |
| Fréquence | Toutes les heures ou plus vite | Quotidienne ou hebdomadaire |

Les deux écrivent dans le même magasin de chunks, et les données que les deux contiennent ne sont stockées qu'une fois. Un dépôt peut suivre une stratégie à chaud horaire et une stratégie à froid hebdomadaire. Les stratégies sont décrites dans [Sauvegardes planifiées](/fr/docs/backup-restore-schedules).

## Voir aussi

- [Instantanés de sauvegarde](/fr/docs/backup-restore-snapshots)
- [Démarrage automatique et reprise](/fr/docs/autostart-recovery)
