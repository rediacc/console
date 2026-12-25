---
title: "Supervision : réparation"
description: "Appliquez les corrections sûres pour les constats de santé des machines et des dépôts, définissez une fenêtre de maintenance et corrigez les collisions de défis ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: fr
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Supervision : réparation

`rdc machine health` ne fait que rapporter. `rdc machine repair` agit sur les constats qui ont une correction sûre, puis revérifie la machine. Chaque correction confirme d'abord que son constat existe encore : une seconde exécution n'a donc rien à faire.

## Lancer une réparation

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Lancez avec `--dry-run` pour lister ce qui s'exécuterait.
2. Lancez sans cette option pour appliquer les corrections autorisées par défaut.
3. Lisez la revérification à la fin. Le code de sortie est `0` lorsqu'il ne reste rien, `1` lorsqu'il reste des avertissements ou des éléments réservés à l'opérateur, et `2` lorsqu'un constat d'erreur ou critique subsiste ou qu'une correction a échoué. La réparation ne se termine jamais avec `3`.

Chaque action est écrite dans le journal de la machine sous le tag `rediacc-repair` et listée dans le tableau `actions` de `--output json`.

## Classes de corrections

| Classe | Comportement |
|---|---|
| `auto-safe` | S'exécute par défaut |
| `auto-with-backup` | S'exécute uniquement avec `--with-backup`, après un instantané réussi ; un instantané en échec annule la correction |
| `operator-only` | Ne s'exécute jamais. La commande affiche ce qu'il faut lancer à la main |

Tout ce qui supprime des données nommées ou dépense de l'argent est `operator-only`.

| Constat | Correction |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, puis nettoyage des conteneurs arrêtés, des volumes orphelins et des images inutilisées |
| `container.unhealthy`, `container.restart-loop` | Redémarrer le conteneur |
| Un service Rediacc exécute encore une version remplacée (le code se termine par `.binary.replaced`) | Redémarrer les services du dépôt concerné (fenêtre de maintenance uniquement) |
| `cert.expiry.near` | Redémarrer le proxy pour qu'il retente le renouvellement |
| `acme.challenge.cname-shared` | Ajouter un enregistrement d'ancre ACME (voir ci-dessous) |
| `repo.health.warning`, `repo.health.error` | Exécuter le `repair()` du dépôt |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Affichés comme une commande à lancer |

Les constats sans correction, comme les défaillances SMART, la température, la mémoire et une vérification de sauvegarde échouée, sont seulement rapportés. Le nettoyage ne touche jamais les répertoires personnels des utilisateurs du Hub.

## Fenêtre de maintenance

Certaines corrections ne s'exécutent que dans la fenêtre de maintenance de la machine, écrite `HH:MM-HH:MM` en UTC (elle peut passer minuit). Une machine sans fenêtre ne les exécute jamais d'elle-même.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` exécute à la main les corrections réservées à la fenêtre.

## Réparation d'un dépôt

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

La commande exécute les fonctions `repair()` qu'un Rediaccfile déclare ([Services](/fr/docs/services)), avec les mêmes classes. Un `repair()` sans déclaration est `operator-only` et ne s'exécute qu'après une invite ou avec `--yes`. La santé est revérifiée ensuite, et le code de sortie suit le niveau final : `0` ok ou aucun contrôle, `1` avertissement, `2` erreur ou réparation échouée.

## Collisions de défis ACME

Un enregistrement DNS générique qui est un CNAME fait suivre chaque nom `_acme-challenge.<host>`, de sorte que les renouvellements de certificats entrent en collision. La correction ajoute un enregistrement TXT avec la valeur `rediacc-acme-anchor` à chaque nom en collision, avec le token Cloudflare du proxy, puis redémarre le proxy. Les enregistrements existants ne sont jamais modifiés. Elle s'exécute aussi pendant `rdc machine infra push`.

Pour une délégation volontaire, comme `_acme-challenge.mail.example.com` pointant vers une autre zone, listez le nom du certificat dans `ACME_DELEGATED_NAMES` dans le `config.env` du proxy. Les noms listés ne sont jamais ancrés ni rapportés. Sans token Cloudflare utilisable, une délégation laisse le constat en `operator-only`. Lorsque le contrôle ne peut pas résoudre un nom, il rapporte `acme.challenge.unknown` comme avertissement.

## Voir aussi

- [Supervision](/fr/docs/monitoring)
- [Services](/fr/docs/services)
- [Dépôts](/fr/docs/repositories)
