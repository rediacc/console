---
title: Accès de l'exécuteur et passes de machine
description: Comment les personnes et le service de commandes atteignent les machines, et comment restreindre les adresses depuis lesquelles les clés SSH peuvent se connecter
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: fr
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Accès à l'exécuteur et passes de machine

Les personnes et le service de commandes atteignent les machines avec des passes de courte durée, et une organisation peut restreindre les adresses réseau depuis lesquelles chaque clé SSH peut se connecter. Pour le modèle d'exécution, voir [Proxy et exécuteur](/fr/docs/proxy-and-executor).

## Passes de machine

Une passe de machine est un certificat SSH valable environ 8 heures, signé par une autorité que détiennent les administrateurs de l'organisation. Les machines font confiance à l'autorité, pas à des clés individuelles. Un membre retiré perd l'accès aux machines à l'expiration de sa passe, ou aussitôt par la coupure d'urgence.

## Enregistrer l'identité d'un hôte

Le service de commandes ne se connecte qu'aux machines dont la clé d'hôte est enregistrée. Une clé d'hôte modifiée est refusée jusqu'à ce qu'un administrateur confirme la nouvelle.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` montre l'analyse sans l'enregistrer. La console web propose la même étape et affiche l'empreinte à confirmer.

## Restreindre les adresses sources

La section `access` de la configuration contient les plages IPv4 et IPv6 autorisées pour les clés SSH, définies pour toute la configuration, par clé ou par machine. Une machine n'accepte alors une clé que depuis les adresses d'où son exécuteur se connecte.

1. Enregistrez une clé avec les plages de l'exécuteur hébergé :

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Les deux plages sont des plages de sortie observées de l'exécuteur hébergé, pas une liste publiée : elles peuvent donc changer.

2. Attribuez la clé à une machine :

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` et `--clear-ranges` ajustent les plages pour cette machine.

3. Prévisualisez, puis écrivez les lignes d'accès sur la machine :

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Lisez les lignes en vigueur avec `rdc machine access show <machine>`.

`machine setup` réapplique les lignes d'accès : une machine reconstruite retrouve donc ses restrictions.

## Envois refusés

| Erreur | Signification | Action |
|---|---|---|
| `ACCESS_LOCKOUT` | L'envoi verrouillerait la session SSH actuelle, car son adresse est hors des plages de la clé utilisée. Rien n'est écrit. | Ajoutez l'adresse actuelle aux plages, ou envoyez depuis une adresse autorisée |
| `ACCESS_FILE_CHANGED` | Le fichier a changé sur la machine entre-temps. Rien n'a été appliqué. | Réessayez l'envoi |

## Voir aussi

- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
- [Modèle de sécurité](/fr/docs/security-model)
- [Console web](/fr/docs/web-console)
