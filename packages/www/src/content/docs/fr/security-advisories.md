---
title: Avis de sécurité
description: Comment les avis de sécurité parviennent à une équipe, comment l'exposition est vérifiée, qui approuve une correction et comment contrôler ce qui est reçu.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: fr
sourceHash: "d400c8474eb4189f"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Avis de sécurité

Rediacc surveille les sources publiques de vulnérabilités, sélectionne les entrées qui comptent et les livre à chaque équipe sous forme de dossier. Un dossier consigne si les conteneurs de l'équipe sont concernés, qui s'en occupe, et quelle correction a été choisie et approuvée.

## Sources et flux sélectionné

- **Les enregistrements sources** viennent de la base OSV et de la liste Known Exploited Vulnerabilities de la CISA. Une source injoignable est affichée comme non récupérée depuis une certaine heure, jamais comme saine.
- **Les avis sélectionnés** sont les entrées publiées par Rediacc : composants et versions concernés, une sonde d'exposition, une invite de correction, une gravité et un indicateur d'exploitation connue. Ils arrivent sous forme de flux signé, et la signature de chaque entrée est vérifiée avant utilisation.

Les installations isolées du réseau importent un fichier de flux avec `rdc advisory import <file>`.

## Préférences

La carte **Avis de sécurité** des paramètres définit une gravité minimale, les composants à ignorer et la réception éventuelle des diffusions. Une diffusion va à toutes les équipes, car l'exposition est inconnue tant qu'elle n'est pas vérifiée. Elle atteint par défaut le propriétaire et les administrateurs de l'équipe, et chaque utilisateur peut la refuser. Les équipes qui ont des étiquettes de pile reçoivent aussi les avis correspondants ([Opérations agentiques](/fr/docs/agentic-operations#stack-labels)).

## Le tableau des dossiers

`/account/advisories` liste les dossiers d'une équipe avec la gravité, l'état, les dépôts concernés et les verdicts, qui détient la prise en charge, la conversation partagée et les questions en attente.

| Action | Effet |
|---|---|
| **Vérifier maintenant** | Exécute le contrôle d'exposition |
| **Corriger avec l'IA** | Le clic de consentement qui lance le modèle chez le propre fournisseur du membre |
| **Prendre en charge** | Indique que le membre s'en occupe ; les autres voient qui la détient et rejoignent la conversation |
| **Ignorer avec un motif**, **Reporter** | Ferme le dossier avec un motif, ou le masque pendant 1, 7 ou 30 jours |

## Contrôle d'exposition

`rdc advisory check <advisory-id> [<repo-ref>...]` exécute la sonde de l'avis sur les conteneurs, sans appel à un modèle, et donne à chaque conteneur un verdict : exposé, vulnérable mais inaccessible, non concerné, ou inconnu (jamais considéré comme sûr). Voir [Avis de sécurité : contrôles et corrections](/fr/docs/security-advisories-fixes#exposure-check).

## Stratégies de correction

Les [stratégies](/fr/docs/security-advisories-fixes#strategies) sont définies, chacune avec sa perte de données indiquée. La carte de question qui les propose est prévue et pas encore branchée.

## Approbations

Aujourd'hui, l'assistant travaille dans la conversation du dossier comme dans toute autre conversation : il demande avant certaines étapes, et d'autres étapes peuvent s'exécuter sans question ([Assistant Chat](/fr/docs/ai-console#assistant-chat)). Prévu et pas encore branché : un administrateur d'équipe répond pour la stratégie, la portée de l'approbation et chaque choix de perte de données, et la première réponse l'emporte et est enregistrée avec le nom de la personne qui a répondu.

Une fois cela branché, une approbation couvrira une seule étape, toutes les étapes sans risque pour les données de la stratégie choisie sur un dépôt, la même stratégie sur tous les dépôts concernés, ou une autorisation permanente pour les étapes sûres de l'avis sur des dépôts nommés. Une approbation est liée au plan : un autre plan a donc besoin de la sienne, et elle expire après 24 heures. Une étape qui peut perdre des données n'est jamais pré-approuvée : elle demande à l'exécution et aucune autorisation ne la lève.

### Approuver depuis une alerte

1. Ouvrez l'alerte, qui mène à `/account/approve/` avec la demande.
2. Lisez le plan, affiché avant que quoi que ce soit soit demandé.
3. Approuvez avec une passkey liée à cette demande. Sans passkey, la session connectée et une vérification renforcée sont utilisées.

La même page approuve les commandes émises par la CLI, avec un code de correspondance. N'approuvez que s'il correspond au code affiché là où la commande s'est exécutée. Une demande expirée ne peut pas être approuvée.

## Sélection (root)

`/account/admin/advisories` est la page de rédaction de l'installation root. Elle liste les enregistrements sources, modifie les avis sélectionnés, les prévisualise par rapport à des jeux d'essai de sondes et les publie ou les retire. **Rédiger avec l'IA** utilise des crédits Rediacc. Un indicateur de diffusion ouvre un dossier pour chaque équipe.

## Voir aussi

- [Avis de sécurité : contrôles et corrections](/fr/docs/security-advisories-fixes)
- [Opérations agentiques](/fr/docs/agentic-operations)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
