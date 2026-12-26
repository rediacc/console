---
title: "Dépannage"
description: "Solutions aux problèmes courants de SSH, de configuration, de dépôts, de services, de Docker et de terminal, et comment contacter le support."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: fr
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# Dépannage

La plupart des problèmes apparaissent à l'un de quelques endroits : la connexion SSH, la configuration de la machine, les services d'un dépôt ou son daemon Docker. Commencez par `rdc doctor`, qui vérifie la CLI, l'agent Rediacc, Docker et la configuration active et se termine avec `0`, `1` (avertissements) ou `2` (erreurs).

## La connexion SSH échoue

1. Testez la connexion avec `rdc term connect server-1 -c "hostname"`. Elle vérifie le DNS, le port SSH et l'authentification par clé en une seule étape.
2. Confirmez l'adresse, l'utilisateur et le port avec `rdc machine list`.
3. Connectez-vous à la main avec `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` pour distinguer un problème de CLI d'un problème de réseau.
4. Actualisez les clés d'hôte avec `rdc machine scan-keys server-1`.

## Clé d'hôte non concordante

Un serveur réinstallé ou des clés SSH modifiées produisent « host key verification failed ». Récupérez les nouvelles clés, ce qui met à jour la configuration :

```bash
rdc machine scan-keys server-1
```

## La configuration de la machine échoue

- L'utilisateur SSH a besoin de `sudo` sans mot de passe.
- Le serveur a besoin d'espace disque libre.
- Relancez avec `--debug` pour une sortie détaillée : `rdc machine setup server-1 --debug`.

Les causes propres aux distributions (SELinux, AppArmor, gestionnaires de paquets, module du noyau manquant) sont décrites dans [Dépannage : distributions](/fr/docs/troubleshooting-distributions).

## La création du dépôt échoue

- Confirmez que la configuration de la machine est terminée, pour que le datastore existe.
- Vérifiez l'espace disque libre.
- Relancez la configuration pour réinstaller l'agent Rediacc s'il manque.

## Les services ne démarrent pas

1. Vérifiez que le Rediaccfile est du Bash valide.
2. Vérifiez qu'il appelle `renet compose --`, et non `docker compose` ([Services](/fr/docs/services)).
3. Vérifiez que les images peuvent être récupérées, par exemple avec `renet compose -- pull` dans `up()`.
4. Lisez les journaux des conteneurs :

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permission refusée

- Les opérations sur les dépôts passent par `sudo` sur le serveur : l'utilisateur SSH doit donc être autorisé à l'utiliser.
- Vérifiez les permissions du répertoire du datastore.

## Problèmes Docker

Les conteneurs sur le Docker de l'hôte au lieu de celui du dépôt, l'absence de réseau dans `docker run` et un daemon qui échoue après une mise à niveau de l'agent Rediacc sont décrits dans [Dépannage : Docker](/fr/docs/troubleshooting-docker).

## Erreurs de permission de VS Code

Une erreur comme `scp: ... Permission denied` sur `rdc vscode connect` vient de fichiers laissés par une session d'une ancienne version de l'agent Rediacc. Les versions actuelles réparent la propriété à la connexion. Si l'erreur persiste, [redémarrez le daemon du dépôt](/fr/docs/troubleshooting-docker) et reconnectez-vous.

## Le terminal ne s'ouvre pas

- Exécutez les commandes en ligne avec `rdc term connect server-1 -c "ls -la"`.
- Ajoutez `--external` pour forcer une fenêtre de terminal séparée.
- Sous Linux, installez `gnome-terminal`, `xterm` ou un autre émulateur de terminal.

## Contacter le support

Lorsque ces solutions ne suffisent pas, la page Support du portail (`/account/support`) envoie un message à l'équipe Rediacc. Les réponses sont attendues sous 48 heures.

1. Exécutez `rdc doctor` et gardez sa sortie.
2. Choisissez un sujet : Demande générale, Support technique, Partenariat, Reprise après sinistre ou Autre.
3. Décrivez le problème avec la commande, le texte de l'erreur et la machine concernée.
4. Sélectionnez **Envoyer le message**.

## Voir aussi

- [Supervision](/fr/docs/monitoring)
- [Dépannage : Docker](/fr/docs/troubleshooting-docker)
- [Services](/fr/docs/services)
- [Prérequis](/fr/docs/requirements)
