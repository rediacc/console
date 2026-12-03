---
title: "Sur site hors ligne et CLI"
description: "Installez le serveur sur une machine isolée du réseau, et installez et mettez à jour la CLI depuis le serveur sur site."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: fr
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Sur site hors ligne et CLI

Les machines isolées du réseau s'installent depuis un bundle signé construit ailleurs. Une fois le serveur en marche, la CLI peut être installée depuis lui et configurée pour se mettre à jour depuis lui. Pour l'installation standard, voir [Installation sur site](/fr/docs/on-premise).

## Installer sur une machine isolée du réseau

1. Sur une machine avec accès à Internet, construisez le bundle :

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   La commande affiche l'empreinte du signataire. Transmettez-la du côté isolé par un autre chemin que le bundle.

2. Déplacez le bundle vers le poste de travail qui joint la machine, et lancez l'installation :

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   L'installation vérifie le bundle, n'appelle rien en amont et s'arrête à l'étape des licences. Elle écrit un fichier de demande de certificat. Seul `--tls byo` fonctionne hors ligne.

3. Sur une machine en ligne et connectée, créez le certificat :

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Relancez l'installation de l'étape 2 avec `--cert cert.json`.

Mettez à niveau de la même façon, avec `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Installer la CLI depuis le serveur

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Le script télécharge la CLI depuis le serveur, lit le canal de mise à jour auprès du serveur et écrit une configuration par défaut qui pointe vers lui. `rdc update` interroge ensuite le serveur. Aucune variable de canal n'est nécessaire.

Sans accès à Internet, définissez aussi l'emplacement des publications pour que les mises à jour viennent du serveur et non du CDN public :

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Utiliser plusieurs serveurs

Les configurations nommées séparent les environnements. Chacune stocke sa propre URL de serveur de comptes et son propre token d'API : changer de configuration change donc tout le contexte.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variables

| Variable | Utilisée par | Rôle |
|---|---|---|
| `REDIACC_SERVER_URL` | Script d'installation | URL du serveur de comptes |
| `REDIACC_RELEASES_URL` | Script d'installation, programme de mise à jour | Point de terminaison des publications. Par défaut : `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Script d'installation | Remplace le canal de mise à jour détecté depuis le serveur |
| `REDIACC_ACCOUNT_SERVER` | CLI | Remplace le serveur de comptes pour toutes les commandes |
| `REDIACC_UPDATE_CHANNEL` | CLI | Remplace le canal pour `rdc update` |

La CLI apprend du serveur lui-même la clé publique de chiffrement du serveur, la version minimale prise en charge de la CLI et le canal de mise à jour : seule l'URL du serveur est donc nécessaire.

## Voir aussi

- [Installation sur site](/fr/docs/on-premise)
- [Licences sur site](/fr/docs/on-premise-licensing)
- [Canaux de publication](/fr/docs/release-channels)
