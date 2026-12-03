---
title: Avis de sécurité
description: Comment les avis de sécurité Rediacc parviennent à une équipe, comment l'exposition est vérifiée, comment les correctifs sont choisis et approuvés, et comment contrôler ce qui est reçu.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: fr
sourceHash: "8117b50e44767293"
sourceCommit: "aa931698b82ad88411d3961713e3e40129811a40"
---

# Avis de sécurité

Rediacc surveille les sources publiques de vulnérabilités, sélectionne les entrées qui comptent et les remet à chaque équipe sous forme de cas. Un cas consigne si les conteneurs de l'équipe sont concernés, qui s'en occupe et quel correctif a été choisi et approuvé.

## Sources et flux sélectionné

Deux couches alimentent le portail :

- **Enregistrements sources.** La base OSV et la liste CISA des vulnérabilités exploitées connues, récupérées par chaque installation. Une source injoignable est affichée comme non récupérée depuis une heure donnée, jamais comme saine.
- **Avis sélectionnés.** Les entrées publiées par Rediacc : composants concernés et plages de versions, une sonde d'exposition, le prompt principal de correctif, une gravité, l'indicateur d'exploitation connue et un indicateur de diffusion. Ils sont récupérés sous forme de flux signé, et la signature de chaque entrée est vérifiée avant usage. Une installation qui ne peut pas joindre le flux affiche tout de même les enregistrements sources avec le prompt de correctif de base.

Une installation isolée du réseau importe un fichier de flux depuis la CLI avec `rdc advisory import <file>`.

## Préférences

La carte **Avis de sécurité** des paramètres contrôle ce que reçoit un utilisateur :

- Une gravité minimale.
- Les composants à ignorer.
- La réception ou non des diffusions.

Une diffusion est un avis que Rediacc envoie à toutes les équipes, parce que l'impact n'est connu qu'après vérification. Les destinataires par défaut sont le propriétaire et les administrateurs de l'équipe, et chaque utilisateur peut se désabonner. Les équipes dotées d'étiquettes de stack reçoivent aussi les avis qui correspondent à leurs étiquettes. Voir [Opérations agentiques](/fr/docs/agentic-operations#stack-labels).

Les alertes du navigateur transmettent l'avis. Le navigateur affiche une notification système même lorsque l'onglet est fermé, par exemple « Approbation requise », et l'alerte ne contient aucune donnée du dépôt. Voir [Application mobile](/fr/docs/mobile-app).

## Le tableau des cas

**/account/advisories** liste les cas d'une équipe avec leur gravité, l'indicateur d'exploitation connue, l'état, les dépôts concernés avec leurs verdicts, qui détient la prise en charge, le chat partagé, ainsi que les questions et approbations en attente.

L'état d'un cas est nouveau, en vérification, non concerné, concerné, en cours, en attente d'approbation, corrigé, ignoré, reporté ou échoué.

Actions :

- **Vérifier maintenant** lance la vérification d'exposition.
- **Corriger avec l'IA** est le clic de consentement qui lance le modèle chez le fournisseur du membre.
- **Prendre en charge** marque le membre qui y travaille. La prise en charge dure 2 heures et se renouvelle à chaque tour. Un second membre voit qui la détient et rejoint le chat partagé.
- **Ignorer avec motif** et **Reporter** pour 1, 7 ou 30 jours.

## Vérification d'exposition

`rdc advisory check <advisory-id> [<repo-ref>...]` exécute la sonde de l'avis sur les conteneurs, sans appel à un modèle. Une sonde lit la version d'un binaire, la version d'un paquet, une valeur d'environnement d'image, une correspondance de configuration ou l'exposition d'un conteneur via ses labels et ses ports publiés. Une sonde ne contient aucune commande libre, seulement des binaires et des arguments autorisés, et sa signature est vérifiée avant exécution.

Chaque conteneur reçoit un verdict :

- **Exposé** : concerné et joignable.
- **Vulnérable, injoignable** : concerné mais non joignable.
- **Non concerné.**
- **Inconnu** : affiché comme inconnu, jamais comme sûr.

## Stratégies de correctif

L'agent propose les stratégies adaptées, la recommandée en premier, sous la forme d'une seule carte de question avec un champ de réponse libre. La perte de données est indiquée pour chacune.

| Stratégie | Ce qui se passe | Perte de données |
|---|---|---|
| Répéter sur un fork, puis appliquer sur place | Le correctif s'exécute d'abord sur un fork, puis sur le dépôt après un snapshot. Recommandée. | Aucune en cas de succès. Un retour au snapshot perd les écritures ultérieures. |
| Sur place avec snapshot | Snapshot, application, vérification. Pour les montées de niveau correctif. | Un retour en arrière perd les écritures ultérieures. |
| Corriger sur un fork, puis promouvoir | Le fork est promu et les anciennes données sont conservées comme fork de sauvegarde. | Les écritures entre le fork et la promotion sont perdues. La carte indique l'écart en minutes. |
| Promouvoir avec gel des écritures | Les écritures sont gelées, un dernier fork est corrigé et promu, puis les écritures reprennent. | Aucune. L'indisponibilité équivaut au gel. |
| Promouvoir avec rattrapage | Les changements depuis le fork sont fusionnés avant la promotion. | Possible, car la fusion travaille sur des fichiers. Désactivée pour les dépôts avec volumes de base de données. |
| Blue-green par bascule de route | Le trafic bascule vers le fork corrigé et peut revenir instantanément. | Les écritures que le fork n'a pas vues. |
| Canari | Une part pondérée du trafic va d'abord vers l'image corrigée. Dépôts de cluster uniquement. | Aucune. |
| Sauvegarde d'abord | Sauvegarde, application sur place, restauration en cas d'échec. | Une restauration perd les écritures ultérieures. |
| Atténuer sans mise à niveau | Un changement de configuration supprime le déclencheur. | La disponibilité, pas les données. |
| Ignorer, reporter ou accepter le risque | L'état du cas change avec un motif. | Aucune. |

Avant le démarrage d'un fork de répétition, l'agent interroge sur la sortie réseau : registre seul, registre plus hôtes listés, internet ouvert, ou aucune. Il demande aussi s'il faut monter les données du fork en lecture seule. Le choix le plus restrictif est recommandé.

L'agent affiche le prompt principal en lecture seule dans le chat sous la forme « Prompt de Rediacc, révision N ».

## Approbations

La stratégie, la portée de l'approbation, chaque choix avec perte de données et chaque abandon reçoivent la réponse d'un administrateur de l'équipe. Les autres membres voient « En attente d'un administrateur de l'équipe », et chaque administrateur de l'équipe reçoit un avis et une alerte. La première réponse l'emporte et est enregistrée avec le nom de son auteur. Une troisième personne voit « Réponse de » et ne peut pas répondre à nouveau.

Ce que couvre une approbation est une seconde question : cette étape, toutes les étapes de la stratégie choisie sur ce dépôt qui ne peuvent pas faire perdre de données, la même stratégie sur tous les dépôts concernés de l'équipe, ou une autorisation permanente pour les étapes sûres de l'avis sur des dépôts nommés. Une approbation est liée à un hachage du plan, donc un plan différent exige sa propre approbation, et elle expire au bout de 24 heures.

Une étape qui peut faire perdre des données n'est jamais couverte à l'avance. Chacune pose sa propre question à l'exécution, indique l'écart, et aucune autorisation, délégation ni fenêtre sans surveillance ne la lève.

### Approuver depuis une alerte

Une alerte ouvre **/account/approve/** avec la demande. La page montre le plan avant de poser quoi que ce soit. Un administrateur de l'équipe approuve avec une passkey dont le défi est lié à cette demande et à ce plan. Sans passkey, la page se rabat sur la session connectée et une vérification renforcée.

La même page approuve aussi une commande émise par la CLI, un chat IA ou une autorisation MCP. Elle affiche le grand repo, la machine, le repo, le demandeur, l'appareil, l'ancienneté de la demande et un code de correspondance. N'approuvez que si le code correspond à celui affiché là où la commande a été lancée. Une demande est En attente, Approuvée, Refusée, Expirée, ou Approuvée et déjà utilisée, et une demande expirée ne peut plus être approuvée.

## Curation (racine)

**/account/admin/advisories** est la page racine de l'installation de rédaction. Elle liste les enregistrements sources, crée et modifie les avis sélectionnés, les prévisualise sur des fixtures de sonde, puis les publie ou les retire. Chaque publication augmente la révision, et une conversation consigne la révision dont elle est partie.

**Rédiger avec l'IA** utilise le fournisseur Rediacc et des crédits Rediacc. Activer l'indicateur de diffusion d'un avis ouvre un cas pour chaque équipe.
