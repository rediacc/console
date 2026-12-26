---
title: "Quitter Rediacc"
description: "Emportez chaque application avec ses données, ses clés et sa configuration, et faites-la tourner avec un Docker ordinaire."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: fr
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Quitter Rediacc

Ces étapes déplacent une application vers un serveur Linux sans Rediacc. Pendant ce temps, les applications continuent de tourner sur leurs machines. Effectuez les étapes 1 et 2 avant la fin du forfait payant. Elles concernent les dépôts Docker sur le stockage local par défaut, pas les dépôts Kubernetes ni Ceph. Les instantanés dans votre propre bucket ne se lisent qu'avec un compte Rediacc ouvert : téléchargez-les donc avant.

- Le nouveau serveur a besoin de Docker avec Compose et de `cryptsetup`. Apportez-y l'image sur un disque externe ou copiez-la avec `rsync --sparse`.
- Le disque doit avoir assez de place pour l'image, qui peut atteindre la taille complète du dépôt. Le nouveau serveur doit aussi en avoir pour les fichiers extraits.
- Les commandes utilisent le tag `latest` et la configuration `rediacc`. Un autre tag remplace `latest` dans les pointeurs et les noms de fichiers. Pour une autre configuration, ajoutez `--config <name>` ; son fichier est `<name>.json`.

## 1. Enregistrer la configuration et les clés

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` récupère la configuration la plus récente et la garde sur cet appareil. Ignorez cette commande si la configuration n'a jamais été dans le [stockage de configuration](/fr/docs/config-storage).
2. Copiez `~/.config/rediacc/rediacc.json` en lieu sûr. Ce fichier contient en clair les clés SSH, la clé de disque de chaque dépôt et les secrets enregistrés.
3. Les deux autres commandes affichent la clé de disque d'un dépôt, c'est-à-dire le champ `credential`, et ses secrets. Conservez-les dans un gestionnaire de mots de passe. Elles exigent un terminal interactif.
4. Avec un mot de passe maître, les secrets du fichier restent chiffrés et les commandes ci-dessus le demandent. `rdc config master-password remove` convertit le fichier en clair.

## 2. Copier l'application et ses données

L'application n'est arrêtée que pendant la copie de son image.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Relancez l'application avec `rdc repo up my-app`, la dernière commande ci-dessus. La copie est `server-1/my-app.latest.<time>.img` sur le disque, et les modifications ultérieures n'y figurent pas. Pour le déménagement définitif, exécutez encore une fois les deux premières commandes et laissez l'application arrêtée. Chaque exécution écrit son propre fichier. Avec `--update`, elle n'envoie que les différences, et la nouvelle copie remplace l'ancienne.

Pour des états plus anciens, téléchargez aussi les sauvegardes hébergées. `rdc backup manifests -o json` affiche les identifiants, chacun avec son dépôt et sa machine :

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Chaque instantané reçoit son propre fichier, `my-app.latest.<snapshot>.img` ; un seul dossier peut donc tous les contenir. Le jeton et les options sont décrits dans [Téléchargement de sauvegarde](/fr/docs/backup-download).

## 3. Ouvrir la copie sans Rediacc

L'image est un disque Linux chiffré standard. Sur n'importe quel serveur Linux doté de `cryptsetup`, ouvrez le fichier le plus récent et saisissez la clé de disque de l'étape 1 :

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` conserve les propriétaires des fichiers, dont les bases de données ont besoin. Une image récupérée avec `--store` se trouve directement dans le dossier indiqué par `--to`, sans le dossier de la machine.

## 4. La démarrer avec un Docker ordinaire

Adaptez d'abord le fichier compose :

1. Ajoutez `ports:` à chaque service qui doit être joignable. Le proxy de Rediacc s'en chargeait jusqu'ici.
2. Remplacez les variables définies par Rediacc, comme `SERVICE_IP`, `DB_IP` et les autres noms `<SERVICE>_IP`, ainsi que `REDIACC_*`. Utilisez le nom du service pour se connecter et `0.0.0.0` pour écouter.
3. Remplacez chaque variable `REDIACC_SECRET_<KEY>` et, sous `secrets:`, chaque chemin de fichier fourni par Rediacc par un `.env` ou un fichier de secret propre à l'application.
4. Déplacez les volumes nommés. Leurs données se trouvent dans `.rediacc/docker/data/volumes/<volume>/_data`.
5. Exécutez à la main ce que `up()` fait dans le Rediaccfile avant de démarrer les conteneurs.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Lisez la sortie de `docker compose config` avant le démarrage. Elle signale chaque variable non définie. Compose démarre quand même avec une valeur vide, y compris pour un secret oublié.

Les noms de service continuent de fonctionner entre les conteneurs. Faites ensuite pointer le domaine vers le nouveau serveur, avec le proxy inverse de votre choix pour HTTPS.

## Ce qui se passe après la fin du forfait

| Quoi | Après la fin |
|---|---|
| Applications en cours | Continuent de tourner et peuvent être redémarrées. Voir [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations) |
| Renouvellements de licence | Se poursuivent, quel que soit le nombre de machines |
| Sauvegardes hébergées | Aucune nouvelle. Restauration et téléchargement restent possibles 30 jours, puis les sauvegardes sont supprimées. Des rappels arrivent par e-mail |
| Sauvegardes dans votre propre bucket | Les fichiers restent dans le bucket, mais seul un compte Rediacc ouvert peut les lire. Téléchargez-les comme à l'étape 2, avec `--from <store-id>` |
| Compte fermé | Le propriétaire peut le restaurer pendant 30 jours. Ensuite, le compte et ses données sont supprimés, stockage de configuration compris |
