---
title: "Privilèges et capacités"
description: "Ce que les fonctions d'un Rediaccfile peuvent faire, comment un opérateur en accorde davantage, et quels labels de capacités les conteneurs peuvent demander."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: fr
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Privilèges et capacités

`up()` et `down()` s'exécutent sous l'utilisateur universel (`rediacc`), pas en root, dans un bac à sable qui limite les endroits où elles peuvent lire et écrire. L'environnement est construit pour la fonction : les variables listées dans [Services](/fr/docs/services), les valeurs `REDIACC_SECRET_*` du dépôt et un `PATH` minimal. `sudo` est indisponible dans tous les cas. Une machine dont le noyau n'a pas le bac à sable refuse `up()` et `down()` au lieu de les exécuter sans confinement.

## Ce qui échoue et comment corriger

Lorsqu'une ligne a besoin de plus que la valeur par défaut, elle échoue avec l'erreur du bac à sable. Le journal et la CLI affichent la ligne correspondante du Rediaccfile avec la commande d'autorisation.

| Un Rediaccfile fait | Il voit | Solution |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Supprimez `sudo`. L'étape n'a soit pas besoin de root, soit besoin d'une autorisation |
| `chown` ou `rm -rf` d'un répertoire que possède un conteneur | `Operation not permitted` | Exécutez l'étape dans un conteneur ponctuel en root : `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Écrit `.env` ou d'autres fichiers dans le montage | Fonctionne, les fichiers appartiennent à l'utilisateur universel | Aucune |
| Lit un chemin système protégé ou un périphérique bloc | `Permission denied` | Demandez une autorisation de chemin à un opérateur |
| Lit directement un secret de type fichier | `Permission denied` | Utilisez les `secrets:` de compose ou un secret en mode env |
| `nvidia-smi` sans autorisation de périphérique | Le périphérique est manquant | Accordez le périphérique, voir [GPU](/fr/docs/gpu) |
| `sysctl -w` | `Permission denied` | Définissez-le une fois sur la machine en tant qu'administrateur |

## Accorder plus d'accès

Seul un opérateur accorde un accès, depuis l'extérieur du dépôt :

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` ajoute un chemin, en lecture seule sauf si `:rw` est donné. La machine refuse un chemin qui atteint un autre dépôt, le datastore ou la configuration propre de Rediacc.
- `--root` exécute les fonctions en root sans abandon de privilèges. Une sauvegarde à froid refuse un tel dépôt.
- Un agent ne peut pas accorder `--root` sauf si l'opérateur a défini `REDIACC_ALLOW_GRAND_REPO` avant le démarrage de l'agent.
- Un fork démarre sans autorisation.

## Déclarer ce dont un Rediaccfile a besoin

Une ligne de commentaire énonce une exigence. C'est seulement une demande, qui n'accorde rien :

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` compare la déclaration avec les autorisations. Lorsqu'une autorisation manque, `up()` est refusé avant qu'aucune ligne s'exécute et le message affiche la commande d'autorisation exacte. `down()` ne la vérifie jamais : un commentaire modifié ne peut donc pas bloquer le `repo down` d'un opérateur. `machine converge` saute un tel dépôt avec `needs_lifecycle_grant`.

## Labels de capacités

Les conteneurs démarrent avec un ensemble minimal de capacités Linux. Un service en demande davantage avec un label compose :

| Label | Accorde | À utiliser pour |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Point de contrôle et restauration CRIU. `--checkpoint` n'est pas accepté dans cette version. Voir [Règles de la migration à chaud](/fr/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` et `/dev/net/tun` | Un client WireGuard dans le conteneur |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Chaque service utilise le réseau de l'hôte : confinez donc un tunnel WireGuard dans un espace de noms réseau du conteneur pour l'empêcher de modifier le routage de l'hôte. Des options comme `privileged: true`, `pid: host` et `ipc: host` sont rejetées quels que soient les labels, et le daemon Docker du dépôt y répond par `403`.

## Voir aussi

- [Services](/fr/docs/services)
- [GPU](/fr/docs/gpu)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
