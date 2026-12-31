---
title: "L'Article 21(2)(d) est une question de fournisseurs. L'auto-hébergement raccourcit la réponse."
description: "L'Article 21(2)(d) de NIS2 inscrit au registre des fournisseurs chaque prestataire présent sur le chemin des données. Quand les sauvegardes et les copies tournent sur les propres serveurs du client et que la clé reste chez lui, le registre raccourcit et les questions difficiles deviennent plus simples."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: fr
audience: "Les RSSI et responsables achats d'entités essentielles ou importantes au sens de NIS2 qui renouvellent des contrats de sauvegarde, de reprise après sinistre ou de traitement de données."
readerProblem: "Chaque fournisseur SaaS présent sur le chemin des données ajoute quatre entrées au registre des fournisseurs, que l'acheteur doit évaluer, surveiller et être capable de remplacer."
benefit: "Des sauvegardes, des restaurations et des copies de production qui tournent sur les propres serveurs du client, avec une clé de chiffrement détenue par le client : l'éditeur du logiciel devient une simple entrée de licence et non un sous-traitant de données."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
sourceHash: "73c45bc6de08dde5"
sourceCommit: "ba89aed61ae17a5a809f928bf9a9d4416d45f863"
translatedFrom: en
---

> **En bref.** L'Article 21(2)(d) de NIS2 fait des fournisseurs présents sur le chemin des données un sujet de conseil d'administration, et la plupart des dispositifs de sauvegarde en inscrivent quatre d'un coup au registre des fournisseurs. Quand le plan de données tourne sur les propres serveurs du client et que le client détient la clé, l'éditeur du logiciel sort du chemin des données et le registre se réduit.
>
> - **Pour qui :** les RSSI et responsables achats qui renégocient des contrats de sauvegarde, de reprise après sinistre ou de traitement de données.
> - **Le problème :** un fournisseur de sauvegarde SaaS fait entrer au registre son application, son cloud, sa garde des clés et ses sous-traitants, et l'acheteur ne peut négocier qu'un seul contrat.
> - **Le résultat :** la relation avec l'éditeur devient une licence logicielle. Le fournisseur de serveurs reste au registre, comme il y figurait déjà.
> - **Un chiffre :** dans le registre d'illustration ci-dessous, la section sauvegarde passe d'un fournisseur critique avec quatre sous-traitants à une entrée IaaS critique et une licence non critique.

## Le problème

En 2020, Blackbaud, fournisseur SaaS pour les associations et les établissements scolaires, a subi une intrusion dans son environnement de sauvegarde. Plus de 13 000 organisations clientes ont été prévenues après coup. Les règlements qui ont suivi comprenaient 49,5 millions de dollars versés aux procureurs généraux d'États américains et une amende de 3 millions de dollars de la SEC pour communication trompeuse. Chacun de ces clients avait un accord de traitement des données, beaucoup avaient lu le rapport SOC 2, et beaucoup avaient inscrit le fournisseur dans un registre des risques, avec un niveau et un responsable. Rien de tout cela n'a arrêté la cascade, car les données se trouvaient du côté du fournisseur.

### Ce que demande le 21(2)(d)

La directive demande aux entités de prendre des mesures qui comprennent « d) la sécurité de la chaîne d'approvisionnement, y compris les aspects liés à la sécurité concernant les relations entre chaque entité et ses fournisseurs ou prestataires de services directs ».

Deux points comptent pour un acheteur. D'abord, l'obligation pèse sur l'entité, pas sur le fournisseur : l'ISO 27001 ou le SOC 2 d'un fournisseur alimente l'évaluation des risques, il ne la remplace pas. Ensuite, la pratique attendue va au-delà du contrat. Le règlement d'exécution (UE) 2024/2690 de la Commission décrit un registre des fournisseurs TIC, classés par criticité, évalués pour le risque qu'ils font peser sur les opérations et les données, et réévalués à intervalles fixes, y compris les propres fournisseurs de ces fournisseurs. En pratique, chaque fournisseur ayant un accès logique aux données de production doit être listé, noté, surveillé et remplaçable. C'est sur « remplaçable » que la plupart des dispositifs achoppent.

### Les quatre couches derrière un contrat SaaS

Quand un produit de sauvegarde SaaS écrit un enregistrement, quatre couches y touchent :

1. **L'application du fournisseur.** Le code qui ingère et achemine les données, exploité et corrigé par le fournisseur.
2. **Le cloud du fournisseur.** La région hyperscaler ou le datacenter où elle tourne, souvent dans le cadre d'un accord de sous-traitance.
3. **La garde des clés par le fournisseur.** Les clés qui protègent les données au repos. Généralement détenues par le fournisseur ; les « clés gérées par le client » résident souvent dans un KMS cloud que l'IAM du fournisseur peut appeler.
4. **Les sous-traitants du fournisseur.** CDN, observabilité, facturation et outils de support, qui peuvent transporter les données ou des métadonnées les concernant.

Chaque couche est une entrée de registre avec son propre historique d'incidents. Renouveler le contrat SaaS renouvelle les quatre, et seule la première est négociable. Les produits de sauvegarde SaaS modernes ont amélioré la séparation des clés et proposent des clés fournies par le client (BYOK) dans leurs forfaits supérieurs, mais la structure à quatre couches reste la même : une intrusion à n'importe quel niveau atteint tous les clients à la fois, car les données de chaque client sont du même côté de la frontière.

## Ce qui change

Avec Rediacc, le plan de données tourne sur des serveurs que le client contrôle. L'outil en ligne de commande tourne sur le poste de l'opérateur et atteint les propres machines du client via SSH ; le composant installé sur le serveur du client y fait le travail. L'opérateur ne se connecte jamais à une infrastructure Rediacc pour sauvegarder, restaurer ou copier un dépôt. L'architecture est décrite dans [Architecture](/fr/docs/architecture).

Pour le registre, trois conséquences en découlent :

- **Aucun cloud Rediacc sur le chemin des données.** Les sauvegardes vont vers une deuxième machine que le client contrôle, ou vers un stockage de sauvegarde hébergé par Rediacc qui ne reçoit que des données chiffrées.
- **La clé reste chez le client.** L'identifiant de chiffrement de chaque dépôt est conservé dans la configuration de l'opérateur et, avec l'outil en ligne de commande utilisé comme décrit ici, n'est jamais envoyé à Rediacc sous forme lisible ([Fichier de configuration](/fr/docs/architecture-config)). Il n'y a pas de séquestre de clés, ce qui signifie aussi que Rediacc ne peut pas récupérer un identifiant perdu.
- **Le stockage de configuration ne peut pas lire la configuration.** Quand la configuration est synchronisée via le serveur de compte, elle est chiffrée côté client et le serveur stocke des données qu'il ne peut pas ouvrir ([Stockage de la configuration](/fr/docs/config-storage)).

Pour les opérateurs auto-hébergés, la relation avec Rediacc est une licence logicielle, pas un accord de traitement des données. Un fournisseur SaaS peut proposer des clés gérées par le client ; il ne peut pas proposer « nous ne sommes pas sur le chemin des données ».

## À quoi cela ressemble

Une ligne de registre d'illustration, rédigée pour montrer la forme du changement. L'entreprise, le fournisseur et les chiffres sont fictifs : un industriel de 280 salariés classé entité importante.

| Champ | Avant : sauvegarde SaaS |
|---|---|
| Fournisseur | Acme Backup SaaS |
| Niveau | Critique |
| Données traitées | Base de données de production, données personnelles des clients, données financières |
| Sous-traitants | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Garde des clés | Gérée par le fournisseur (clés fournies par le client absentes du forfait actuel) |
| Plan de sortie | « Export des données en CSV sous 30 jours après la résiliation » |

| Champ | Après : auto-hébergé chez un fournisseur IaaS |
|---|---|
| Fournisseurs | (1) [Rediacc](/fr/legal-information), licence logicielle ; (2) le fournisseur IaaS |
| Niveau | (1) Non critique, pas de plan de données ; (2) Critique, plan de données sous le contrôle du client |
| Données traitées | (1) Aucune ; (2) Volumes chiffrés, clés détenues par le client |
| Sous-traitants | (1) Aucun en usage auto-hébergé ; (2) ceux listés dans le DPA du fournisseur IaaS |
| Garde des clés | Client |
| Plan de sortie | `rdc repo pull orders --from-machine backup-1` depuis la deuxième machine, ou `rdc backup restore orders@server-1 -m server-1 --as orders-restored` depuis un snapshot stocké |

L'entrée critique passe au fournisseur IaaS, une relation que la plupart des équipes évaluent déjà et pour laquelle elles ont déjà un DPA. L'éditeur du logiciel devient une entrée de licence.

## Preuves

- **Chemin des données :** dans une installation auto-hébergée, le poste de travail, le serveur du client et la cible de sauvegarde du client sont les seuls endroits par lesquels transitent les données des dépôts ([Architecture](/fr/docs/architecture)).
- **Garde des clés :** les identifiants des dépôts résident dans la configuration de l'opérateur ; le stockage de configuration synchronisé ne contient que des données chiffrées côté client ([Stockage de la configuration](/fr/docs/config-storage)).
- **Correspondance article par article :** ce que Rediacc couvre et ne couvre pas pour chaque article de NIS2 et de DORA est public dans [NIS2 et DORA](/fr/docs/legal-nis2-dora).

## Limites

L'auto-hébergement change la liste des fournisseurs ; il ne la supprime pas.

- **D'autres fournisseurs demeurent.** Le fournisseur de matériel ou d'IaaS, l'hyperviseur, le système d'exploitation, le registre de conteneurs et chaque image de base restent des entrées du registre.
- **Pas encore de certifications.** Rediacc ne détient aujourd'hui ni ISO 27001, ni SOC 2, ni BSI C5. L'argument du chemin des données réduit ce que ces certifications couvriraient, mais ne les remplace pas pour un acheteur qui les exige.
- **La GRC reste à l'équipe.** Rediacc tient un journal local chaîné par hachage des changements de configuration, des refus et des révélations effectués via `rdc`, que vérifie `rdc config audit verify` ([Journal d'audit](/fr/docs/ai-agents-safety-audit)). Il ne fournit ni registre des fournisseurs, ni cadre de contrôle, ni collecte de preuves ; ceux-ci viennent toujours d'une plateforme GRC.
- **Les options hébergées sont un choix.** Les équipes qui optent pour le stockage de sauvegarde hébergé par Rediacc ou pour la console hébergée ajoutent Rediacc comme prestataire de services pour cette partie. Les sauvegardes hébergées restent chiffrées. La console hébergée [ouvre des parties de la configuration](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) et traite les commandes et leurs résultats sous forme lisible pendant qu'elle travaille.
- **Un identifiant perdu est perdu.** Sans séquestre, la sauvegarde des identifiants revient au client.

### Six questions à poser à tout fournisseur « prêt pour NIS2 »

1. **Où se trouve la clé de nos données au repos ?** « Dans notre HSM » ou « dans un KMS que nous pouvons appeler » place le fournisseur dans la chaîne des clés.
2. **Qui, chez le fournisseur, pourrait techniquement lire nos données, contrat mis à part ?** Pas qui en a le droit ; qui le pourrait, journal d'audit désactivé.
3. **La restauration est-elle testée sur une vraie copie de production, ou sur des données synthétiques ?** La seconde option teste l'intégrité des fichiers, pas la reprise (voir [l'efficacité continue](/fr/blog/nis2-effectiveness-without-theatre)).
4. **La piste d'audit indique-t-elle si c'est un humain ou un agent IA qui a agi ?** L'activité des agents croît vite, et un journal incapable de les distinguer sera lu comme une lacune.
5. **Quels sous-traitants ont un accès logique, métadonnées comprises ?** Les outils de facturation, d'observabilité et de support voient généralement des métadonnées, qui peuvent révéler une structure même quand le contenu est chiffré.
6. **Qu'advient-il du chemin des données si le fournisseur est racheté par un acquéreur hors UE ?** Une promesse de résidence des données aujourd'hui n'engage pas pour les trois années à venir.

Un fournisseur qui répond à quatre questions sur six et nomme ouvertement les deux autres est plus crédible qu'un fournisseur qui répond aux six avec assurance.

## Prochaine étape

Dessinez les quatre couches de votre fournisseur de sauvegarde actuel et passez-le au crible des six questions, puis comparez avec la correspondance article par article dans [NIS2 et DORA](/fr/docs/legal-nis2-dora). La résidence des données est traitée dans [Souveraineté des données](/fr/docs/legal-data-sovereignty), et le volet coûts dans [la vraie facture](/fr/blog/nis2-the-real-bill).
