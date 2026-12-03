---
title: "Règles de la migration à chaud"
description: "Étiquetez les conteneurs pour le point de contrôle et la restauration, et écrivez des applications qui survivent à une restauration."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: fr
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Règles de la migration à chaud

Le point de contrôle et la restauration (CRIU) enregistre l'état mémoire des conteneurs en marche pour qu'ils continuent là où ils se sont arrêtés, sur la même machine ou sur une autre. Il est facultatif pour chaque conteneur, et les applications doivent tolérer les réinitialisations de connexion qu'une restauration provoque.

## Activer avec un label

Ajoutez `rediacc.checkpoint=true` à chaque conteneur dont l'état de processus doit être conservé. Les conteneurs sans le label, comme les bases de données et les caches, démarrent à neuf et récupèrent par leurs propres mécanismes (un journal d'écriture anticipée ou un fichier en ajout seul). CRIU est installé par `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ne définissez pas les capacités CRIU à la main. `renet compose` ajoute le minimum dont un conteneur étiqueté a besoin : un petit ensemble de capacités supplémentaires, aucun confinement AppArmor et l'espace de noms utilisateur de l'hôte. Les conteneurs sans le label gardent la posture par défaut, plus stricte. Le profil seccomp par défaut de Docker reste en place.

## Flux de point de contrôle

| Commande | Effet |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Enregistre l'état des processus avant l'arrêt. Le `repo up` suivant le restaure. C'est le flux principal sur la même machine. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Capture l'état mémoire et disque des conteneurs étiquetés et transfère le volume. Restaurez sur la cible. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Clone l'état du parent en marche dans un fork. Le `repo up` du fork le restaure pendant que le parent continue de fonctionner. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Déplace un dépôt avec l'état de ses processus. |
| `rdc repo up <repo> --skip-checkpoint` | Ignore l'état enregistré et démarre à neuf. |

`repo up` restaure automatiquement les données de point de contrôle lorsqu'elles existent. La restauration suit le `depends_on` de compose : les bases de données démarrent et deviennent saines d'abord, puis les conteneurs applicatifs étiquetés sont restaurés.

Les processus restaurés qui détiennent les adresses de loopback du parent sont redirigés vers les adresses propres du fork : ils utilisent donc les données du fork et jamais celles du parent.

## Écrire des applications qui survivent à une restauration

- **Les connexions TCP sont périmées après une restauration.** Aucun flux pris en charge ne conserve les connexions établies : chaque connexion persistante (pools de bases de données, websockets, files) doit donc gérer `ECONNRESET` et se reconnecter.
- Utilisez des bibliothèques de pools de connexions qui se reconnectent automatiquement.
- Ajoutez un filet de sécurité pour les erreurs de socket périmé levées par les composants internes des bibliothèques, comme un gestionnaire `uncaughtException` dans Node.js.
- Laissez les politiques de redémarrage tranquilles. Elles sont gérées automatiquement.
- Connectez-vous aux autres services par nom de service, pas par les noms DNS de Docker.

Le [modèle heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) est une implémentation de référence.

## Voir aussi

- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Dépôts](/fr/docs/repositories)
- [Tutoriel de migration à chaud](/fr/docs/tutorial-live-migration)
