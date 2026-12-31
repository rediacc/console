---
title: Secrets, masquage et forks pour les agents IA
description: Comment la précondition --current, les marqueurs de masquage et les secrets par dépôt empêchent un agent IA de lire ou de remplacer des identifiants, et ce qu'un fork hérite malgré tout.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: fr
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Les modifications sensibles suivent la règle de `passwd(1)` : pour changer un secret, il faut prouver qu'on connaît la valeur actuelle. Les humains et les agents passent par la même porte, sans contournement par le clavier. Les secrets sont aussi masqués à la lecture, de sorte qu'un agent peut suivre une valeur sans la voir.

## La précondition `--current`

1. L'appelant transmet le texte en clair actuel avec `--current -`, par l'entrée standard.
2. La CLI le hache et compare le hachage à l'empreinte de la valeur stockée.
3. Si les deux correspondent, la modification est écrite. Sinon, elle est refusée et auditée.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` lit une valeur sur l'entrée standard, ce qui la garde hors de l'historique du shell et de la liste des processus. Un appel ne lit qu'une seule valeur : on retire donc d'abord l'ancienne, puis `--current null` indique qu'il n'y en a aucune. Pour un secret par dépôt, les deux commandes sont `rdc repo secret unset <repo> --key <KEY> --current -` et `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Un agent qui n'a jamais eu l'ancienne valeur ne peut pas franchir la porte. Elle bloque la rotation silencieuse, bloque la recherche du texte en clair (la réponse d'empreinte n'en contient aucun) et attrape l'écriture d'une valeur de test depuis un shell de production.

Pour effectuer une rotation sans l'ancienne valeur, un humain dans un terminal interactif exécute `rdc config field rotate --pointer <pointer> --new -`, ou passe `--rotate-secret` à `rdc repo secret set`. Les agents et les scripts sans terminal ont toujours besoin de `--current`.

Pour lister les champs qu'un appelant doit traiter comme sensibles, exécutez `rdc config field list --sensitive --output json`. La commande renvoie chaque modèle de pointeur et son genre (`secret`, `credential`, `pii` ou `identifier`).

### Indications d'action suivante

Une précondition en échec renvoie un objet `errors[].next` dans l'enveloppe JSON. Un agent transmet `next.options[].run` tel quel à l'humain au lieu d'inventer une commande. L'option de rotation est destinée à l'humain et refusée à l'agent. La structure des champs est décrite dans [Sortie JSON](/fr/docs/ai-agents-json-output#structured-next-action-hints).

## Masquage

Les lectures comme `config show`, `config field get` et `config edit --dump --redacted` renvoient des marqueurs pour les champs secrets :

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Le suffixe de 8 caractères est une courte empreinte. Il distingue deux valeurs et ne peut pas être inversé. `--reveal` ne fonctionne que pour un humain dans un terminal interactif. Les agents sont refusés, et chaque autorisation ou refus est audité.

Le [chat du portail web](/fr/docs/ai-console) masque aussi les secrets dans la sortie des outils avant que le modèle ne la lise. Le masqueur connaît les valeurs exactes des secrets que la conversation a ouverts (champs de configuration de genre `secret` ou `credential`, et secrets de dépôt enregistrés), étendues à leurs graphies courantes. Il masque aussi les valeurs qui correspondent à des modèles de secrets connus, comme les paires clé-valeur, les options de ligne de commande et les identifiants présents dans les URL. Le modèle lit un marqueur à la place de chaque valeur.

Un second contrôle analyse l'ensemble du prompt sortant à la recherche de valeurs connues. Une valeur qui a échappé au premier masquage y est remplacée, et l'événement est comptabilisé sous `secret_redacted_late`.

La personne qui lit le chat voit toujours la sortie réelle. Chaque valeur masquée s'affiche sous la forme d'une pastille indiquant « Masqué à l'IA : » suivi du libellé du secret. Un clic sur la pastille affiche la valeur à cet endroit. La valeur provient de la copie de la sortie que la page détient déjà, et aucune requête n'est envoyée pour la récupérer.

Le chat énonce lui-même la limite : les secrets connus sont masqués à l'IA, ce qui ne garantit pas que tous les secrets le soient. Un secret pour lequel le masqueur n'a ni valeur ni modèle parvient au modèle en clair. Gardez donc les identifiants hors des fichiers et de la sortie des commandes dans la mesure du possible ([secrets par dépôt](/fr/docs/repositories-secrets)). Les secrets de moins de six caractères ne sont pas toujours masqués.

## Ce que Rediacc n'isole pas

Un fork démarre comme une copie exacte du dépôt parent. Le code, les données et les fichiers `.env` sont identiques dans le fork. Un identifiant durable d'un service tiers (une clé de paiement, une clé d'accès cloud) présent dans le dépôt est donc lisible par un agent qui travaille dans le fork, et le service tiers ne peut pas distinguer le fork de la production.

| Frontière | Responsable |
|---|---|
| Données du dépôt, périmètre d'accès, garde-fous des agents, journal d'audit, injection des secrets au déploiement | Rediacc |
| Code applicatif qui utilise les secrets, et identifiants intégrés dans une image | Développeur du dépôt |

L'atténuation intégrée consiste en les [secrets par dépôt](/fr/docs/repositories-secrets). Ils vivent à part du disque du dépôt et ne sont pas copiés dans un fork, qui démarre donc avec une table de secrets vide. La même porte `--current` les protège. Un fichier compose d'un dépôt ne peut pas référencer les secrets d'un autre dépôt.

Deux pratiques comblent les lacunes restantes :

1. Gardez les identifiants de production hors des fichiers du dépôt. Un `.env` intégré dans l'image, ou un identifiant écrit dans un volume pendant `up()`, est copié dans chaque fork. Déplacez ceux qui existent déjà vers les secrets par dépôt.
2. Restreignez le réseau sortant d'un fork là où l'application le permet. Un nouveau fork reçoit la politique `registry` : le fork lui-même n'atteint rien à l'extérieur, et seul son démon Docker télécharge des images. Le fork lui-même peut toujours résoudre des noms via les serveurs de noms de sa machine, et `none` y met aussi fin. `rdc repo policy set <fork> --egress` la restreint à `none` ou l'élargit à une liste d'hôtes ([Sortie réseau d'un fork](/fr/docs/repositories-limits#fork-egress)).

## Voir aussi

- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
- [Journal d'audit](/fr/docs/ai-agents-safety-audit)
- [Stockage de configuration chiffré](/fr/docs/config-storage)
