---
title: "Règles de la migration à chaud"
description: "Ce que rdc fait de --checkpoint et --skip-checkpoint dans cette version, et ce que l'option exigeait jusqu'à présent."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: fr
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Règles de la migration à chaud

> `--checkpoint` n'est pas accepté dans cette version. L'application démarre à partir de son disque. Cette page décrit ce qui pourrait revenir dans une version ultérieure.

| Commande | Effet |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo up <repo> --skip-checkpoint` | Sans effet dans cette version : l'application démarre toujours à partir de son disque. |

## Dans une version ultérieure

L'option pourrait revenir dans une version ultérieure. Voici ce qu'elle exigeait jusqu'à présent.

Le point de contrôle et la restauration (CRIU) enregistre l'état mémoire des conteneurs en marche pour qu'ils continuent là où ils se sont arrêtés, sur la même machine ou sur une autre. Il est facultatif pour chaque conteneur, et les applications doivent tolérer les réinitialisations de connexion qu'une restauration provoque.

### Activer avec un label

Ajoutez `rediacc.checkpoint=true` à chaque conteneur dont l'état de processus doit être conservé. Les conteneurs sans le label, comme les bases de données et les caches, démarrent à neuf et récupèrent par leurs propres mécanismes (un journal d'écriture anticipée ou un fichier en ajout seul). CRIU est installé par `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ne définissez pas les capacités CRIU à la main. `renet compose` ajoute le minimum dont un conteneur étiqueté a besoin : un petit ensemble de capacités supplémentaires, aucun confinement AppArmor et l'espace de noms utilisateur de l'hôte. Les conteneurs sans le label gardent la posture par défaut, plus stricte. Le profil seccomp par défaut de Docker reste en place.

### Flux de point de contrôle

`repo up` restaure automatiquement les données de point de contrôle lorsqu'elles existent. L'image mémoire n'est rechargée que si rien ne s'est exécuté sur le disque depuis sa capture. Sinon l'application démarre à partir de son disque, et rdc le signale. La restauration suit le `depends_on` de compose : les bases de données démarrent et deviennent saines d'abord, puis les conteneurs applicatifs étiquetés sont restaurés.

Les processus restaurés qui détiennent les adresses du parent atteignent à la place les services propres du fork : ils utilisent donc les données du fork et jamais celles du parent.

### Écrire des applications qui survivent à une restauration

- **Les connexions TCP sont périmées après une restauration.** Aucun flux pris en charge ne conserve les connexions établies : chaque connexion persistante (pools de bases de données, websockets, files) doit donc gérer `ECONNRESET` et se reconnecter.
- Utilisez des bibliothèques de pools de connexions qui se reconnectent automatiquement.
- Ajoutez un filet de sécurité pour les erreurs de socket périmé levées par les composants internes des bibliothèques, comme un gestionnaire `uncaughtException` dans Node.js.
- Laissez les politiques de redémarrage tranquilles. Elles sont gérées automatiquement.
- Connectez-vous aux autres services par nom de service, pas par les noms DNS de Docker.

Le [modèle heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) est une implémentation de référence.

### Limites du point de contrôle et de la restauration

Les points de contrôle ont ces contraintes :

- **Noyau.** Linux 6.1 ou plus récent sur les deux machines.
- **Réseau de l'hôte.** Les conteneurs avec des configurations réseau personnalisées ne peuvent pas faire l'objet d'un point de contrôle.
- **Mémoire.** Le point de contrôle est aussi gros que la mémoire résidente du processus. Un processus qui met 4 Go en cache produit un point de contrôle de 4 Go.
- **Fork à chaud sur la même machine.** `rdc repo fork <name> --tag <tag> --checkpoint` suivi de `rdc repo up` fonctionne pendant que le parent tourne. Les processus restaurés sont redirigés des adresses du parent vers celles du fork, et la première réutilisation d'une connexion TCP restaurée échoue encore.

## Voir aussi

- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Dépôts](/fr/docs/repositories)
- [Tutoriel de migration à chaud](/fr/docs/tutorial-live-migration)
