---
title: "Conformité HIPAA"
description: "Comment l'architecture de chiffrement et d'isolation de Rediacc répond aux exigences de garanties de la loi HIPAA pour la protection des informations de santé."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: fr
sourceHash: "a1ff1efe4a4013c1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

La loi Health Insurance Portability and Accountability Act (HIPAA) fixe les normes américaines de protection des informations de santé des patients (PHI) détenues par les entités couvertes et leurs associés. Texte complet : [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc fournit des garanties techniques. La conformité HIPAA exige aussi des politiques, une analyse des risques, de la formation et des accords qu'aucun logiciel ne fournit.

## Garanties techniques

| Exigence | Référence | Capacité de Rediacc |
|-------------|-----------|--------------------|
| Contrôle d'accès | 45 CFR 164.312(a) | Authentification par clé SSH, tokens d'API limités avec liaison à l'IP, isolation entre les dépôts. |
| Contrôles d'audit | 45 CFR 164.312(b) | Le journal d'audit couvre l'authentification, les tokens d'API, le stockage de configuration, les licences et les opérations sur les machines, avec revue par utilisateur et par équipe et export JSON. |
| Intégrité | 45 CFR 164.312(c) | Les forks conservent une copie des données d'origine avant une modification. `rdc repo admin validate` vérifie le dépôt chiffré, son système de fichiers et sa configuration. |
| Chiffrement | 45 CFR 164.312(a)(2)(iv) | Chaque dépôt est chiffré au repos avec sa propre clé. Le stockage de configuration est chiffré côté client. |
| Sécurité de la transmission | 45 CFR 164.312(e) | Les opérations distantes s'exécutent par SSH, et les sauvegardes transfèrent des volumes chiffrés. |

## Garanties administratives et physiques

| Exigence | Capacité de Rediacc |
|-------------|--------------------|
| Accès du personnel | Tokens d'API limités et accès par équipe, les tokens étant révoqués au retrait d'une équipe. |
| Incidents de sécurité | Le journal d'audit enregistre qui a fait quoi pour les opérations qu'il couvre. Sur les offres payantes, les enregistrements de flux et une chronologie d'investigation ajoutent des preuves, montrant le volume et la destination, pas le contenu. Aucun rapport propre à HIPAA n'est généré. |
| Plan de continuité | Sauvegarde chiffrée vers plusieurs destinations avec `rdc repo push` et `rdc repo pull`, et forks pour la reprise. |
| Sécurité des locaux et des appareils | Le client contrôle les machines. Un dépôt démonté est un volume chiffré illisible sans les identifiants. |

## Accords d'association commerciale

Le logiciel Rediacc s'exécute sur l'infrastructure du client, et les données des dépôts ne transitent pas par les systèmes de Rediacc. Un BAA est généralement nécessaire avec le fournisseur d'infrastructure, comme un hébergeur cloud ou de colocation.

Le stockage de configuration facultatif synchronise des configurations chiffrées côté client par les serveurs de Rediacc, qui ne peuvent pas les déchiffrer. La nécessité d'un BAA pour le service de comptes de Rediacc dépend de ce que l'organisation y stocke. Gardez les PHI hors des entrées de configuration, des noms de dépôts et des tags, et confirmez la position avec un conseil juridique.

## Copies de développement

Un fork d'un dépôt de PHI contient des PHI. Les hooks `up()` du Rediaccfile peuvent exécuter les propres scripts de l'organisation après un fork pour retirer les PHI et les tokens. Rediacc ne désidentifie pas lui-même les données : vérifiez donc le résultat avant que les développeurs utilisent la copie.

## Voir aussi

- [Vue d'ensemble de la conformité](/fr/docs/legal-overview)
- [Stockage de configuration](/fr/docs/config-storage)
- [Modèle de sécurité](/fr/docs/security-model)
