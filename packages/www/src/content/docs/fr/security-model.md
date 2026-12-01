---
title: Modèle de sécurité
description: Qui peut voir quoi dans le stockage de configuration, comment les clés sont cloisonnées, comment les commandes dangereuses sont approuvées, ce que les agents peuvent atteindre et ce qui est récupérable.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: fr
sourceHash: "40c46bd4e0729add"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Modèle de sécurité

Cette page indique ce que protège le stockage de configuration, quelle clé ouvre quoi, comment les commandes dangereuses sont approuvées et ce que chaque type d'appelant peut atteindre. Pour la mise en place, voir [Stockage de configuration](/fr/docs/config-storage) ; pour les sessions et les tokens, voir [Sécurité du compte et API](/fr/docs/account-security).

## La règle

Une clé d'organisation (la CEK) chiffre les configurations de toutes les équipes. Le serveur ne stocke que du texte chiffré et ne détient jamais la CEK, le secret de déverrouillage d'un membre ni sa clé privée, de sorte qu'il ne déchiffre jamais une configuration.

## Qui peut voir quoi

![Hiérarchie des clés](/img/security-key-hierarchy.svg)

*Le serveur détient les clés du SDK et de la phrase secrète de l'organisation ; seuls les membres ouvrent la CEK.*

![Qui peut voir le contenu d'une configuration](/img/security-who-can-see.svg)

*Ce que chaque type d'attaquant peut lire.*

Une configuration stockée est chiffrée en trois couches. La couche externe et la couche interne dépendent des clés du serveur. La couche intermédiaire est la clé propre à la configuration sous la CEK, que seuls les membres ouvrent : la clé de déverrouillage d'un membre ouvre sa clé privée personnelle, qui ouvre sa copie scellée de la CEK.

| L'attaquant détient | Voit le contenu de la configuration | Pourquoi |
|---|---|---|
| Une copie de la base de données seulement | Non | Les blobs de configuration vivent dans le stockage d'objets, pas dans la base |
| La base de données et le stockage d'objets | Non | La couche de la phrase secrète de l'organisation exige un secret du Worker, et la couche de la CEK exige la clé de déverrouillage d'un membre |
| Une compromission complète du serveur | Non | Les couches du serveur tombent, mais aucune CEK, aucun secret de déverrouillage ni aucune clé privée ne se trouve sur le serveur |
| L'appareil d'un membre retiré | Ce qui a déjà été récupéré | Le prochain changement de clé ne lui donne rien |
| Une URL d'agent divulguée | Une configuration, en tant que cet utilisateur | Voir [Agents et MCP distant](#agents-and-remote-mcp) |

Le serveur peut toujours voir les métadonnées (identifiants de configuration, équipes, versions, horodatages, tailles de blob) et peut refuser, retarder ou supprimer des requêtes. Chaque blob est lié à son magasin, sa configuration, son équipe et sa version, si bien que le serveur ne peut pas en échanger ni en modifier un sans être détecté, et la CLI refuse une version plus ancienne que celle qu'elle a déjà vue.

## Portée des clés

![Portée des clés](/img/security-key-scope.svg)

*Un magasin et une CEK par organisation ; les équipes relèvent du contrôle d'accès, pas de clés distinctes.*

- Un magasin de configuration par organisation, et une CEK par magasin. Les équipes relèvent du contrôle d'accès côté serveur, pas d'une isolation cryptographique.
- Chaque membre possède une paire de clés personnelle. La CEK est scellée pour sa moitié publique, et chacune des clés de déverrouillage du membre (passkeys avec PRF et code de récupération) ouvre sa moitié privée.
- Chaque configuration a sa propre clé de contenu sous la CEK. Une délégation à un agent porte la clé de contenu d'une seule configuration, de sorte qu'aucune autre ne s'ouvre avec elle.
- La politique d'autorisation de chaque configuration est un enregistrement distinct, sous une clé dérivée de la CEK.
- Un secret de machine enrôle une machine sans interface et agit comme le membre qui l'a créé.

## Rôles des passkeys

| Rôle | Passkey | Finalité |
|---|---|---|
| Clé de déverrouillage | Une passkey avec PRF : clé de sécurité, téléphone, trousseau iCloud, Google Password Manager, 1Password | Ouvre la configuration |
| Clé d'approbation | N'importe quelle passkey, Bitwarden compris | Signe les approbations ; n'ouvre jamais la configuration |

Une même passkey fait les deux par défaut lorsqu'elle peut déverrouiller. Un membre, ou l'organisation, peut exiger une clé d'approbation distincte. Chaque membre conserve le code de récupération et une seconde clé de déverrouillage.

## Approbations

- **Mode sécurisé (par défaut).** Une pression par commande dangereuse. Chaque approbation signe exactement cette commande et n'est valable qu'une fois.
- **Dangerously allow.** L'organisation l'active (désactivé par défaut). Un membre l'enclenche pour 15 minutes à 8 heures ; une bannière s'affiche tant qu'il est actif, et il prend fin quand la configuration se verrouille.
- **Demande toujours.** Les dépôts grand, la suppression de dépôts entiers et toute commande proposée par une IA.
- **Routines planifiées.** Les contrôles de sécurité et de CVE, les sauvegardes et les contrôles de santé n'appliquent que les types de correctif qu'un administrateur a approuvés d'avance, sur les machines et dépôts approuvés pour eux ; tout le reste attend une personne.

## Changement de clé

Changer la CEK scelle automatiquement la nouvelle clé pour chaque membre actuel, rechiffre chaque configuration, son historique et sa politique, et remplace le secret propre au serveur. Les membres retirés ne reçoivent rien. Les administrateurs comparent un court code de vérification avec chaque membre pour confirmer que le serveur a bien remis la vraie clé du membre. Une organisation peut choisir à la place de réinviter chaque membre après un changement de clé.

## Le service de commandes

Le service de commandes exécute les commandes de la [console web](/fr/docs/web-console) (voir [Proxy et Executor](/fr/docs/proxy-and-executor)).

- Le navigateur vérifie la clé signée du service, épinglée dans l'application web et dans la CLI, avant de lui sceller quoi que ce soit.
- Ce que le navigateur scelle est lié à la session, à l'organisation et à la cible. Les sessions se terminent après 30 minutes d'inactivité et au plus après 8 heures.
- Chaque commande et sa sortie sont scellées de bout en bout. Le service hébergé ne reçoit que ce dont chaque commande a besoin, et le travail sans surveillance ne reçoit que les machines et dépôts approuvés pour lui.
- Une machine sans identité d'hôte enregistrée est refusée tant qu'un administrateur ne l'a pas enregistrée une fois (analyse, puis confirmation).

Le service hébergé ne voit que ce dont une commande a besoin, pendant quelques minutes. Un service auto-hébergé et la CLI s'exécutent sur les propres hôtes de l'organisation, si bien qu'aucun système de Rediacc ne voit de secret.

## Accès aux machines

Les personnes atteignent les machines avec des laissez-passer machine de courte durée : des certificats SSH d'environ 8 heures émis par une autorité que détiennent les administrateurs. Un membre retiré perd l'accès aux machines à l'expiration de son laissez-passer, ou immédiatement grâce à la coupure d'urgence.

## Agents et MCP distant

![Flux du MCP distant](/img/security-remote-mcp-flow.svg)

*Un appel client passe par le Worker MCP jusqu'à l'executor de l'organisation ; une délégation expirée renvoie le client se réautoriser.*

Une délégation à un agent est le détenteur de clé derrière une URL de MCP distant. Elle porte la clé de contenu d'une configuration ainsi que les clés de politique de la configuration d'équipe de la délégation et de la configuration au niveau de l'organisation, jamais la CEK, de sorte qu'un agent lit exactement ce que lit sa personne.

- **Durée de vie.** Une URL vit 7 jours par défaut et 30 jours au maximum, puis expire ou est révoquée. Une délégation expirée est refusée et le client se réautorise.
- **Portée.** Une délégation atteint une configuration et appartient à une région (eu, us ou asia). Une URL présentée à une autre région est refusée, avec la bonne région indiquée, et n'est jamais transmise. Les installations on-premise forment une seule région.
- **Politique.** Un agent n'agit que là où un accord humain explicite et le plafond de la politique l'autorisent tous deux, et chaque commande dangereuse qu'il propose attend l'approbation d'une personne. Un agent ne peut ni modifier la politique, ni lire des valeurs secrètes, ni élargir sa propre délégation.
- **Rayon d'impact.** Une URL divulguée agit comme cet utilisateur sur sa seule configuration jusqu'à son expiration ou sa révocation.

La sortie des outils parvient au fournisseur de modèle que l'utilisateur connecte, que Rediacc ne choisit pas.

### On-premise

Il n'y a pas de Cloudflare dans le chemin. Les secrets du Worker du cloud deviennent des variables d'environnement ou de la configuration sur l'hôte du client, de sorte que l'accès à l'hôte remplace la frontière du secret de Worker du tableau ci-dessus, et les appels d'outils s'exécutent sur le propre service de commandes du client.

## Politique

![Plafond de la politique](/img/security-policy-ceiling.svg)

*Un agent n'agit que là où l'accord humain et l'intersection des politiques d'organisation et d'équipe l'autorisent tous deux.*

La politique est un enregistrement distinct, scellé par entrée de configuration avec des données authentifiées qui lient magasin, configuration, équipe, version et génération de clé. Le serveur ne peut pas la lire, et un enregistrement rejoué ou échangé échoue à son étiquette d'intégrité.

Seul un propriétaire ou un administrateur de l'organisation écrit la politique de l'organisation, et seul un administrateur d'équipe (ou un propriétaire ou administrateur) écrit celle de son équipe. Une écriture exige la 2FA, une session élevée et une approbation. Tous les membres et tous les services de commandes qui les servent la lisent. Une clé verrouillée par l'organisation est ignorée dans la politique d'une équipe.

## Dans le navigateur

- La CEK reste dans un worker d'arrière-plan et ne peut pas être exportée.
- Les pages affichent les secrets masqués et ne révèlent qu'une valeur à la fois, pendant 2 minutes.
- Une politique de sécurité du contenu stricte n'autorise que les scripts provenant de l'origine propre de l'application web.

Ce qu'aucune conception ne peut empêcher : les outils de développement dans le propre navigateur déverrouillé d'une personne, un script qui s'exécute dans la page pendant qu'elle est déverrouillée, une application web malveillante servie par un serveur non fiable et les extensions de navigateur ayant accès à la page.

## Ce qui est récupérable

![Chemins de déverrouillage et de récupération](/img/security-unlock-recovery.svg)

*Chaque méthode de déverrouillage aboutit à la CEK, et le kit de récupération est obligatoire.*

| Situation | Récupération |
|---|---|
| Appareil perdu | Déverrouiller avec la seconde clé de déverrouillage, puis ajouter un remplaçant |
| Clés de déverrouillage perdues | Déverrouiller avec le kit de récupération, puis enrôler une nouvelle passkey |
| Kit perdu | Le régénérer depuis une clé de déverrouillage valide ; l'ancienne version imprimée cesse de fonctionner |
| Tout est perdu | Un propriétaire ou un administrateur ajoute de nouveau le membre |
| Le dernier détenteur de clé perd tout | Irrécupérable, c'est pourquoi une seconde clé de déverrouillage et un second détenteur de clé sont demandés |
| Membre retiré | Ses clés et ses tokens disparaissent aussitôt ; le prochain changement de clé ne lui donne rien |

Le serveur refuse de supprimer une clé de déverrouillage, de retirer un membre ou d'accepter le départ d'un membre si cela laissait moins de deux détenteurs de clé et aucun code de récupération.
