---
title: "Provisionnement cloud"
description: "Créez et détruisez des serveurs chez un fournisseur cloud depuis la CLI rdc, configuration et proxy compris."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: fr
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# Provisionnement cloud

Au lieu de créer un serveur à la main, enregistrez une fois un fournisseur cloud et laissez `rdc machine provision` créer la machine virtuelle, l'enregistrer et la configurer. Le provisionnement passe par [OpenTofu](https://opentofu.org/), qui doit être installé sur le poste de travail.

## Préparer

1. Installez OpenTofu depuis [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Enregistrez une clé SSH dans la configuration, pour que les nouveaux serveurs lui fassent confiance :

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exportez le token d'API du fournisseur dans une variable d'environnement. Le token n'est jamais passé sur la ligne de commande.

## Ajouter un fournisseur

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Option | Description |
|--------|-------------|
| `--provider <source>` | Fournisseur connu comme `linode/linode` ou `hetznercloud/hcloud`. Seuls quelques-uns sont testés. Les réglages pour AWS, Azure et Google Cloud ne sont pas encore testés |
| `--source <source>` | Source OpenTofu d'un fournisseur personnalisé, avec `--resource`, `--ipv4-output` et `--ssh-key-attr` pour le décrire |
| `--token-env <var>` | Variable d'environnement qui contient le token d'API |
| `--region <region>`, `--type <type>`, `--image <image>` | Valeurs par défaut pour les nouvelles machines |
| `--ssh-user <user>` | Utilisateur SSH, `root` par défaut |

`--provider` ou `--source` est obligatoire. `rdc provider list` affiche les fournisseurs enregistrés et `rdc provider remove <name>` en supprime un.

## Provisionner une machine

```bash
rdc machine provision prod-2 --provider my-linode
```

La commande :

1. Crée la machine virtuelle.
2. Attend SSH.
3. Enregistre la machine dans la configuration.
4. Installe l'agent Rediacc et ses dépendances.
5. Configure le proxy et le DNS, en reprenant le domaine de base des machines voisines sauf si `--base-domain` est donné.

`--region`, `--type` et `--image` remplacent les valeurs par défaut du fournisseur pour une machine. `--no-infra` saute l'étape du proxy et du DNS, et `--debug` affiche une sortie détaillée.

## Déprovisionner une machine

```bash
rdc machine deprovision prod-2
```

La commande détruit la machine virtuelle et la retire de la configuration. Elle demande une confirmation sauf si `--force` est donné, et ne fonctionne que pour les machines créées avec `machine provision`. `--archive-repos` archive les entrées de configuration des dépôts placés sur la machine, avec les identifiants conservés et restaurables.

La commande liste d'abord les dépôts présents sur la machine. Elle est refusée, avec `--force` aussi, quand l'un d'eux n'est pas nommé par la configuration actuelle ou quand la liste ne peut pas être lue, car le dépôt d'une autre configuration serait perdu. Une machine qui a disparu ou ne répond plus se retire de la configuration avec `rdc machine remove prod-2`, qui ne détruit rien. Si le serveur existe encore, supprimez-le ensuite chez le fournisseur.

## Voir aussi

- [Configuration d'une machine](/fr/docs/setup) pour les serveurs créés à la main
- [Configuration du trafic public](/fr/docs/setup-infrastructure) pour l'étape du proxy et du DNS
- [Sauvegarde et restauration](/fr/docs/backup-restore) pour protéger les dépôts avant le déprovisionnement
