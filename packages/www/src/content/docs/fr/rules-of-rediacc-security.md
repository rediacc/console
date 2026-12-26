---
title: "Règles de sécurité"
description: "Chiffrement, identifiants, bac à sable et politiques de sécurité de l'hôte pour les dépôts Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: fr
sourceHash: "92afe2bc30b4bc06"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Règles de sécurité

Les dépôts sont chiffrés au repos et isolés les uns des autres. Quelques conséquences touchent le fonctionnement des applications et des opérateurs, et elles sont rassemblées ici.

## Chiffrement et identifiants

- **Le chiffrement est obligatoire** pour les dépôts standard, et chaque dépôt a sa propre clé.
- **Les identifiants vivent dans la configuration de la CLI**, `~/.config/rediacc/rediacc.json` pour la configuration par défaut. Perdre la configuration signifie perdre l'accès aux volumes chiffrés : sauvegardez-la donc.
- **Ne validez jamais d'identifiants dans un dépôt de code.** Utilisez `env_file`, les secrets par dépôt (voir [Dépôts](/fr/docs/repositories-secrets)) et les secrets générés dans `up()`.
- **Isolation.** Le daemon Docker, le réseau et le stockage de chaque dépôt sont séparés de ceux de tous les autres dépôts de la machine.

## Bac à sable

Les agents IA travaillent par défaut en mode fork uniquement. Chaque dépôt a sa propre clé SSH, et chaque connexion est placée dans un bac à sable : les autres dépôts sont illisibles, les écritures dans le répertoire personnel sont propres à chaque dépôt, et le noyau impose la frontière.

`sudo` échoue dans un bac à sable avec `no new privileges flag is set`. C'est voulu : le bac à sable interdit l'élévation de privilèges, et le propriétaire du dépôt a déjà toutes les permissions nécessaires à l'intérieur du dépôt. Exécutez le travail privilégié de l'hôte hors du bac à sable, ou depuis `up()` dans un Rediaccfile déployé avec `rdc repo up`.

## Politiques de sécurité de l'hôte

`rdc machine setup` n'installe aucune politique SELinux ni aucun profil AppArmor personnalisé. Les conteneurs s'exécutent sous la politique par défaut de l'hôte sur chaque OS pris en charge. Les hôtes qui exigent un confinement plus strict au niveau des conteneurs doivent le configurer avant de déployer.

| OS | Politique par défaut |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor avec le profil de conteneur Docker standard |
| Fedora 43, Oracle Linux 10 | SELinux en mode enforcing, contexte de conteneur standard ; aucune politique supplémentaire |
| Debian 13 | AppArmor disponible mais non appliqué à tous les domaines ; le profil Docker s'applique tout de même |

La seule exception est un conteneur étiqueté `rediacc.checkpoint=true`, qui s'exécute sans confinement AppArmor (voir [Règles de la migration à chaud](/fr/docs/rules-of-rediacc-criu)). Si la configuration échoue avec des refus SELinux, voir [Dépannage](/fr/docs/troubleshooting).

## Voir aussi

- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
- [Prérequis](/fr/docs/requirements)
- [Modèle de sécurité](/fr/docs/security-model)
