---
title: "Dépannage : distributions"
description: "Corrigez les refus SELinux et AppArmor, les erreurs du gestionnaire de paquets et un module du noyau manquant sur les systèmes d'exploitation de serveur pris en charge."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: fr
sourceHash: "5316d00ba4ff2e70"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Dépannage : distributions

Les systèmes d'exploitation de serveur pris en charge sont Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 et Oracle Linux 10 ([Prérequis](/fr/docs/requirements)). Ils diffèrent par la politique de sécurité et le gestionnaire de paquets. La plupart des configurations fonctionnent sans modification ; les cas ci-dessous couvrent les exceptions.

## Refus SELinux

Fedora 43 et Oracle Linux 10 exécutent SELinux en mode enforcing. La configuration n'installe aucune politique personnalisée. Lorsque la configuration échoue avec des refus d'accès, trouvez-les dans le journal d'audit :

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Si un refus nomme un chemin de fichier, réétiquetez-le avec `restorecon -v /path` plutôt que de désactiver SELinux. Pour écarter ou confirmer SELinux temporairement, exécutez `sudo setenforce 0`, puis `sudo setenforce 1` une fois le réétiquetage effectif.

## Refus AppArmor

Ubuntu 24.04 et openSUSE Leap 16.0 exécutent AppArmor. Lorsqu'un conteneur est bloqué, cherchez le refus :

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Le point de contrôle et la restauration est le cas connu : les conteneurs étiquetés `rediacc.checkpoint=true` s'exécutent automatiquement sans confinement. Aucune autre configuration de profil n'est nécessaire. Voir [Règles de Rediacc](/fr/docs/rules-of-rediacc).

## Erreurs du gestionnaire de paquets

| OS | Erreur | Solution |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Un cache est brièvement en retard. Relancez `apt-get update` après environ 15 secondes |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Métadonnées de dépôt périmées. Exécutez `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Exécutez une fois `sudo zypper refresh rediacc` |

## Module btrfs introuvable

Sur RHEL 10, Rocky Linux 10 et AlmaLinux 10, `rdc machine setup` échoue avec :

```
Module btrfs not found
```

Le noyau RHEL 10 d'origine est livré sans ce module, ce qui est une décision de la distribution et non une faute de Rediacc. Utilisez plutôt Oracle Linux 10 : son Unbreakable Enterprise Kernel par défaut l'inclut. Voir [Prérequis](/fr/docs/requirements).

## Voir aussi

- [Dépannage](/fr/docs/troubleshooting)
- [Prérequis](/fr/docs/requirements)
