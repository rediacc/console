---
title: Journal d'audit des actions des agents IA
description: Lisez et vérifiez le journal d'audit local, inviolable, qui enregistre chaque modification de configuration, chaque refus et chaque révélation effectués via rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: fr
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Chaque modification de la configuration, chaque refus et chaque autorisation `--reveal` effectués via `rdc` écrivent une ligne dans un journal d'audit local. Chaque ligne porte le hachage de la ligne précédente, de sorte que modifier ou supprimer une ligne rompt la chaîne pour toutes les lignes suivantes. Le journal ne contient jamais de valeurs secrètes, ce qui permet de le partager avec un auditeur de sécurité ou de le joindre à un rapport de bogue. La chaîne a une limite : le journal est un fichier sur l'ordinateur où `rdc` s'exécute, donc une personne qui contrôle cet ordinateur pourrait toujours remplacer le fichier entier.

## Ce qu'une ligne enregistre

Chaque ligne est un JSON avec l'heure, l'acteur (`human`, ou `agent` avec les signaux qui l'ont identifié), la commande, les chemins de configuration touchés, le résultat et le hachage de la ligne précédente. Le résultat est `ok`, `refused` (avec un motif) ou `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Le journal se trouve dans le répertoire de configuration Rediacc de l'utilisateur, n'est lisible que par cet utilisateur et fait l'objet d'une rotation à 10 Mo. Pour les organisations qui utilisent le stockage de configuration chiffré, le serveur conserve une seconde chaîne par organisation et par jour.

## Lire le journal

1. Listez les entrées récentes : `rdc config audit log --since 24h`.
2. Filtrez par chemin : `rdc config audit log --path '/credentials/*'`.
3. N'affichez que les actions des agents : `rdc config audit log --actor agent`.
4. Suivez les nouvelles entrées en direct : `rdc config audit tail` (Ctrl+C l'arrête).

## Vérifier la chaîne

Exécutez `rdc config audit verify`. La commande indique soit que la chaîne est intacte sur N entrées, soit la première ligne où le fichier a été modifié ou corrompu.

## Ce que le journal ne contient jamais

- Les valeurs secrètes en clair, les phrases secrètes, les tokens et les clés SSH.
- L'ancienne et la nouvelle valeur d'une vérification `--current` en échec. Seul le préfixe de 8 caractères de l'empreinte apparaît.

## Voir aussi

- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
- [Secrets, masquage et forks](/fr/docs/ai-agents-safety-secrets)
- [Modèle de sécurité](/fr/docs/security-model)
