---
title: Prérequis
description: Plateformes de poste de travail et de serveur prises en charge pour exécuter Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: fr
sourceHash: "b8b4753d2bab81c4"
sourceCommit: "c069840acb0ffb53e2cd02b1e09f1d7bfd502425"
---

# Prérequis

Deux machines interviennent : un poste de travail qui exécute la CLI `rdc` et un ou plusieurs serveurs qui hébergent les dépôts. Le poste de travail pilote les serveurs par SSH : les prérequis diffèrent donc de chaque côté.

## Poste de travail

| Plateforme | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel ou Apple Silicon |
| Linux x86_64 | glibc 2.31 ou plus récente (Ubuntu 20.04, Debian 11, Fedora 34 ou plus récent) |
| Windows | 10, via l'installateur PowerShell |

Le poste de travail a aussi besoin d'une paire de clés SSH et d'un accès réseau au port SSH de chaque serveur (22 par défaut). Alpine 3.19+ et Arch Linux peuvent aussi installer la CLI, mais pas comme serveurs. Voir [Installation](/fr/docs/installation).

## Serveur

Le serveur exécute `renet` en root. Il gère les images disque chiffrées et un daemon Docker isolé par dépôt. Pour le choix entre les deux binaires, voir [rdc et renet](/fr/docs/rdc-vs-renet).

### Systèmes d'exploitation pris en charge

Cinq distributions sont testées à chaque pull request et sont les seules prises en charge. Toutes fonctionnent sur `x86_64`.

| OS | Version | Noyau | Contrôle d'accès obligatoire |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (recommandé) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor disponible |
| Fedora | 43 | 6.12 | SELinux en mode enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, avec UEK | UEK | SELinux en mode enforcing |

D'autres distributions systemd avec Docker et cryptsetup peuvent fonctionner, mais peuvent casser lors d'une mise à niveau sans préavis.

Le stockage chiffré de Rediacc a besoin du module noyau `btrfs`. Le noyau RHEL 10 d'origine est livré sans lui : Rocky Linux 10, AlmaLinux 10 et RHEL 10 ne peuvent donc pas être des serveurs. Oracle Linux 10 le peut, car son Unbreakable Enterprise Kernel (UEK) inclut btrfs.

### Oracle Linux 10 : activer Landlock

Landlock est intégré à UEK mais absent de la liste de démarrage par défaut, et les shells et transferts de dépôts en ont besoin. Ajoutez-le, puis redémarrez :

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Politiques de sécurité

La configuration n'installe aucune politique SELinux ni aucun profil AppArmor personnalisé. Les conteneurs de dépôts s'exécutent sous la politique de conteneurs par défaut de l'hôte sur chaque OS pris en charge. La seule exception est un conteneur étiqueté pour le point de contrôle et la restauration, qui s'exécute sans confinement AppArmor. Les hôtes qui exigent un confinement plus strict des conteneurs doivent le configurer avant de déployer. Voir [Règles de Rediacc](/fr/docs/rules-of-rediacc) et [Dépannage](/fr/docs/troubleshooting) pour les refus pendant la configuration.

### Compte et ressources

- Un utilisateur avec des droits `sudo`, de préférence sans mot de passe
- La clé publique du poste de travail dans `~/.ssh/authorized_keys`
- Au moins 20 Go de disque libre, davantage pour de plus grosses charges
- Un accès à Internet pour récupérer les images Docker, ou un registre privé

### Installé par la configuration

`rdc machine setup` installe Docker, containerd, cryptsetup et le binaire `renet`. Aucun ne demande d'installation manuelle. Avec `--offline`, Docker et ses outils doivent déjà être présents.

**Plus d'une machine.** Un seul serveur suffit pour commencer. Aller au-delà demande jusqu'à quatre étapes, chacune facultative :

1. **Un serveur.** `rdc machine setup` crée un datastore local, un système de fichiers btrfs adossé à un fichier sur le disque propre du serveur. Voir [Datastores](/fr/docs/setup-datastore).
2. **Plusieurs serveurs.** `rdc repo push <repo> --to <machine>` copie un dépôt vers un autre serveur, et `rdc repo migrate <repo> --to <machine>` l'y déplace pendant qu'il continue de tourner. Voir [Copies de machine à machine](/fr/docs/backup-restore-machine-copy) et [Migrer un dépôt](/fr/docs/repositories-migrate).
3. **Stockage partagé.** Un datastore sur un cluster Ceph externe répartit ses données sur de nombreux disques et machines. Une seule machine le détient à la fois, et `rdc datastore attach <datastore> --to <machine>` le déplace vers une autre : le stockage d'une machine en panne peut ainsi être repris (`--force` écarte un détenteur qui ne l'a pas libéré proprement). Voir [Utiliser Ceph pour un stockage partagé](/fr/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Clusters.** `rdc cluster create` construit un cluster Kubernetes (k3s). Avec ses volumes sur Ceph, `rdc cluster fork` et `rdc cluster migrate` copient ou déplacent un cluster entier en marche vers d'autres machines sur le même stockage Ceph. Voir [Kubernetes](/fr/docs/kubernetes) et [Clusters Kubernetes](/fr/docs/kubernetes-clusters).

Chaque machine d'un cluster utilise une licence flottante. Voir [Emplacements de machine et clusters](/fr/docs/subscription-licensing-slots#clusters).

## Machines virtuelles locales

Tester des déploiements en local avec `rdc ops` exige KVM sous Linux ou QEMU sous macOS. Voir [VM expérimentales](/fr/docs/experimental-vms).

## Voir aussi

- [Installation](/fr/docs/installation)
- [Configuration d'une machine](/fr/docs/setup)
- [Démarrage rapide](/fr/docs/quick-start)
- [Limites et quotas](/fr/docs/limits) et [Abonnement et licences](/fr/docs/subscription-licensing) pour les limites de machines selon l'offre
