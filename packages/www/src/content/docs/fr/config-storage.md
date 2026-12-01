---
title: Stockage de configuration
description: Synchronisation de configuration chiffrée côté client, avec clés de déverrouillage, clés d'approbation et kit de récupération
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: fr
sourceHash: "d7d21ab1892d2c84"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Stockage de configuration

Le stockage de configuration garde les configurations CLI d'une organisation synchronisées entre appareils et membres de l'équipe. Une clé d'organisation chiffre sur l'appareil les configurations de toutes les équipes, et le serveur ne stocke que du texte chiffré. Le serveur ne détient jamais la clé d'organisation et ne déchiffre donc aucune configuration. La section [Sécurité](#security) précise exactement ce que cela protège et ce qu'il ne protège pas.

## Comment les clés s'articulent

- **Clé d'organisation.** Une clé par organisation ouvre toutes les configurations. Chaque membre détient sa propre copie scellée.
- **Paire de clés personnelle.** Chaque membre possède une paire de clés personnelle. La clé d'organisation est scellée pour sa moitié publique, et les clés de déverrouillage du membre ouvrent la moitié privée.
- **Clés de déverrouillage.** Une passkey compatible PRF, ou le code de récupération. N'importe laquelle des clés de déverrouillage d'un membre ouvre la configuration.
- **Clés d'approbation.** N'importe quelle passkey. Une clé d'approbation signe les approbations de commandes dangereuses et n'ouvre jamais la configuration.

## Clés de déverrouillage et clés d'approbation

| Rôle | Quelles passkeys | Ce qu'elle fait |
|------|----------------|--------------|
| **Clé de déverrouillage** | Une passkey capable de produire un secret PRF : une YubiKey ou autre clé de sécurité FIDO2, un téléphone via QR, le trousseau iCloud, Google Password Manager, 1Password | Ouvre la configuration |
| **Clé d'approbation** | N'importe quelle passkey, Bitwarden compris | Approuve les actions dangereuses par une signature |
| **Code de récupération** | Un code généré `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` dans un kit imprimé ou téléchargé | Ouvre la configuration quand aucune passkey n'est à portée de main |

Par défaut, une même passkey remplit les deux rôles quand elle peut déverrouiller. Un membre peut exiger pour lui-même une clé d'approbation distincte, et une organisation peut l'exiger pour tous, afin qu'un ordinateur portable déverrouillé ne suffise jamais à lui seul pour approuver une commande dangereuse.

Chaque membre conserve le code de récupération et ajoute une seconde clé de déverrouillage, par exemple une clé de sécurité en plus du téléphone, pour que la perte d'un appareil ne bloque pas l'accès. Les clés de déverrouillage s'ajoutent et se retirent sur la page Stockage de configuration sans rien rechiffrer. Une organisation qui veut un déverrouillage uniquement matériel active la politique **passkey obligatoire**, qui n'autorise que les passkeys et les codes de récupération.

Le déverrouillage est propre à chaque appareil : un nouvel appareil se déverrouille une fois, puis les opérations quotidiennes de la CLI fonctionnent sans toucher une passkey ni saisir de code de récupération.

## Prérequis

- **Authentification à deux facteurs** activée sur le compte
- Une **clé de déverrouillage** : un fournisseur de passkeys avec prise en charge PRF sur l'appareil, ou un téléphone via QR
- **Navigateur** : Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+

## Configuration

1. Ouvrez **Stockage de configuration** dans la barre latérale, puis cliquez sur **Configurer le stockage de configuration**.
2. La liste des exigences vérifie le navigateur, la 2FA et l'état de la session.
3. Enregistrez une clé de déverrouillage, puis cliquez sur **Créer le magasin de configuration**. Le navigateur crée la clé d'organisation et la paire de clés personnelle, et scelle les deux avant que quoi que ce soit n'atteigne le serveur.
4. Enregistrez le **kit de récupération**. La configuration ne se termine pas sans lui.
5. Ajoutez une seconde clé de déverrouillage, et une clé d'approbation si l'organisation en exige une distincte.

### Téléphone via QR

Un poste de bureau sans authentificateur PRF local peut utiliser un téléphone : le navigateur affiche un code QR, le téléphone approuve la demande de passkey via WebAuthn hybride, et le résultat PRF déverrouille comme le ferait une passkey locale. Si un résultat PRF n'ouvre pas la clé, la page demande de réenregistrer la passkey au lieu d'afficher une erreur de déchiffrement. Le PRF hybride nécessite iOS 18.4+ ou un Android récent.

### Kit de récupération

Chaque membre reçoit un kit de récupération lors de son enrôlement : le nom du magasin, l'e-mail du compte, la date de création, le code en groupes, un QR du code et les étapes de récupération. Un contrôle de sauvegarde demande les 4 derniers caractères du code, ou le scan de son QR, avant que l'enrôlement continue. Un déverrouillage avec le code de récupération avertit chaque membre du magasin, et le membre conserve alors le code ou le remplace.

### Filet de sécurité

Le serveur refuse de supprimer une clé de déverrouillage, de retirer un membre ou d'accepter le départ d'un membre quand cela laisserait le magasin avec moins de deux détenteurs de clé et sans code de récupération. Les secrets de machine et les délégations aux agents ne comptent pas comme détenteurs de clé. Si le dernier détenteur de clé perd toutes ses clés de déverrouillage et le kit, le magasin est irrécupérable.

## Compatibilité des fournisseurs PRF

| Fournisseur | Clé de déverrouillage (PRF) | Clé d'approbation | Plateformes |
|----------|:----------------:|:------------:|-----------|
| YubiKey / clés de sécurité FIDO2 | ✅ | ✅ | Windows 11, macOS, Linux |
| Trousseau iCloud | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Multiplateforme |
| Extension Bitwarden | ❌ | ✅ | Multiplateforme |
| Windows Hello | ❌ | ✅ | Windows |

## Approbations

Une commande dangereuse est une commande qui modifie ou supprime des données sur une machine ou un dépôt.

- **Mode sécurisé (par défaut).** Chaque commande dangereuse demande une pression avec la clé d'approbation. L'approbation couvre exactement cette commande, une seule fois : un paramètre modifié ou une seconde exécution redemande.
- **Dangerously allow.** Désactivé par défaut ; un propriétaire ou un administrateur de l'organisation l'active pour l'organisation. Un membre l'enclenche ensuite pour 15 minutes à 8 heures avec une approbation. Une bannière reste affichée sur chaque page jusqu'à la fin, et le mode s'arrête plus tôt si la configuration se verrouille.
- **Demande toujours.** Les modifications des dépôts grand, la suppression de dépôts entiers et toute commande proposée par une IA demandent une approbation dans tous les modes.
- **Routines planifiées.** Les contrôles de sécurité et de CVE, les sauvegardes et les contrôles de santé s'exécutent d'eux-mêmes uniquement pour les types de correctif qu'un administrateur a approuvés pour eux, sur les machines et dépôts approuvés pour eux. Tout le reste attend une personne.

## Membres

Les membres se gèrent dans **Stockage de configuration → Membres**.

- **Ajouter un membre.** Le nouveau membre crée une paire de clés personnelle dans le navigateur. Le navigateur déverrouillé d'un administrateur lui scelle la clé d'organisation.
- **Code de vérification.** La page des membres affiche un court code de vérification pour chaque membre, et le membre voit le même code sur sa propre page de clés. Comparer les deux confirme que la clé remise par le serveur est bien celle du membre.
- **Retirer un membre.** Les clés et les tokens du membre sont supprimés aussitôt (2FA et réauthentification requises). Il ne reçoit rien après le prochain changement de clé.

Les configurations du magasin sont cloisonnées par équipe, et ce cloisonnement est un **contrôle d'accès côté serveur, pas une isolation cryptographique** : une clé d'organisation chiffre les configurations de toutes les équipes, et le serveur fait respecter les équipes qu'un membre peut lire.

## Changement de clé

Changer la clé d'organisation (sur la page Stockage de configuration, ou avec `rdc vault rotate-key`) :

- Scelle automatiquement la nouvelle clé pour chaque membre actuel. Les membres gardent leurs clés de déverrouillage et leur code de récupération et n'ont pas besoin d'une nouvelle invitation.
- Rechiffre chaque configuration, son historique et sa politique, et remplace le secret propre au serveur.
- Ne donne rien aux membres retirés.
- Met fin aux secrets de machine et aux délégations aux agents, qui sont émis de nouveau.

Une organisation peut choisir à la place **réinviter après un changement de clé** : la nouvelle clé va à l'administrateur uniquement, et chaque autre membre rejoint de nouveau par une invitation.

## Enrôlement CLI sans interface

Une machine sans navigateur (un serveur, un runner CI, un service de commandes auto-hébergé) s'enrôle avec un secret de machine :

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Prérequis :

- Un **secret de machine** créé sur la page Secrets de machine pendant que le magasin est déverrouillé. Le secret `RM1-` s'affiche une seule fois avec son identifiant, et sa portée est l'organisation, une équipe ou une configuration.
- Un **token d'API avec la portée `config:enroll`**.

Le secret vient de `REDIACC_MACHINE_SECRET`, sinon de l'entrée standard, sinon d'une invite masquée ; ce n'est jamais un argument de ligne de commande. Un secret de machine agit comme le membre qui l'a créé, et le révoquer sur la page Secrets de machine arrête les nouveaux enrôlements et ses tokens.

## Comment les clés atteignent la CLI

`rdc vault enable` remet une clé d'appareil à la CLI via le serveur de compte. La CLI et le navigateur ne se parlent jamais, si bien que cela fonctionne de la même façon sur un serveur sans navigateur, dans WSL avec le navigateur sous Windows, ou avec un téléphone.

1. Connectez la CLI avec `rdc auth login`. Le serveur lie la demande à ce compte.
2. La CLI affiche un lien et un **code d'appairage** tel que `7KQ2-M9XD-P4RT`. Le lien garde ses secrets après le `#`, que les navigateurs n'envoient jamais à un serveur.
3. Ouvrez le lien dans un navigateur connecté au même compte, et saisissez le code d'appairage affiché dans le terminal.
4. Déverrouillez avec une clé de déverrouillage. Le navigateur scelle une clé d'appareil pour la CLI, et le serveur relaie un blob qu'il ne peut pas lire.
5. La CLI stocke la clé d'appareil dans le trousseau du système et signale la réussite.

La demande expire au bout de 10 minutes, et **Ctrl+C** dans la CLI l'annule. Le code d'appairage est dérivé de la clé contenue dans le lien, de sorte qu'un lien substitué échoue à la comparaison et que rien n'est libéré.

## Activation et lectures hors ligne

`rdc vault enable` relie la configuration active au magasin. Quand le magasin est vide, l'activation l'alimente depuis la configuration locale et la récupère en retour pour prouver l'aller-retour. Quand le magasin a déjà du contenu, l'activation le réconcilie et s'interrompt en cas de divergence réelle, sauf si `--force` est passé.

Une fois activée, la configuration conserve un cache de lecture chiffré :

- **Les lectures fonctionnent hors ligne**, avec un avertissement d'obsolescence sur stderr indiquant la version et l'heure en cache.
- **Les écritures exigent le serveur et échouent en mode fermé.** Si une commande d'écriture a réussi, la modification est sur le serveur.
- **Les modifications concurrentes** depuis deux machines se résolvent par pull, rejeu et push, de sorte qu'une modification simultanée ailleurs n'est pas écrasée.
- **Une configuration locale** (sans bloc `remote`) fonctionne entièrement hors ligne.

## Ce qui est synchronisé

Tout ce qui se trouve dans une configuration est synchronisé, y compris l'ID réseau de chaque dépôt, sauf ces champs propres à l'appareil : `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, ainsi que les champs de connexion `account.accountServer` et `account.e2ePublicKey`.

## Versions et restauration

Le serveur conserve les 50 dernières versions de chaque configuration.

```bash
rdc vault versions
rdc vault restore <version>
```

Une restauration publie l'ancien contenu comme une nouvelle version au-dessus de la version courante, et chaque appareil la reçoit à son prochain pull.

## Dans le navigateur

- La clé d'organisation reste dans un worker d'arrière-plan du navigateur et ne peut pas être exportée. Un seul déverrouillage sert tous les onglets ouverts.
- Les pages affichent les secrets masqués. Une seule valeur à la fois est révélée, pendant 2 minutes.
- La configuration se verrouille à la demande, à la déconnexion, ou après la durée d'inactivité choisie par le membre (de 5 minutes à 4 heures, 30 par défaut), plafonnée par le maximum de l'organisation. Un verrouillage met aussi fin aux sessions de commandes et à Dangerously allow.

## Sécurité

**Ce qui est protégé.** Les configurations stockées restent confidentielles face à une compromission du stockage et du code du serveur : le serveur ne détient ni clé d'organisation, ni secret de déverrouillage, ni clé privée. Chaque configuration est liée à son magasin, son équipe et sa version, si bien que le serveur ne peut pas en échanger ni en modifier une sans être détecté.

**Ce qu'aucune conception ne peut empêcher.** Les outils de développement dans le propre navigateur déverrouillé d'une personne, un script qui s'exécute dans la page pendant qu'elle est déverrouillée, une application web malveillante servie par un serveur non fiable et les extensions de navigateur ayant accès à la page.

| Le serveur peut | Le serveur ne peut pas |
|---|---|
| Voir les identifiants de configuration, les équipes, les numéros de version, les horodatages, les tailles de blob, le nombre et le type des champs, ainsi que les adresses IP des clients | Voir les noms de machines, de dépôts ou de stockages (ils sont masqués) ni aucune valeur de configuration |
| Refuser, retarder ou supprimer des configurations et leur historique | Servir le contenu d'une configuration pour celui d'une autre, ni le modifier, sans que l'appareil le détecte |
| Servir une ancienne version à un appareil qui n'en a jamais vu de plus récente | Servir à la CLI une version plus ancienne que celle qu'elle a déjà vue |

Autres garde-fous :

- **Supprimer exige de savoir.** Retirer une valeur validée exige de prouver qu'on connaissait la valeur, de sorte qu'un agent disposant d'un accès partiel ne peut pas supprimer des champs en silence.
- **Tokens rotatifs.** Chaque requête fait pivoter le token de configuration ; un token est lié à l'adresse IP de sa première utilisation et expire au bout de 7 jours.
- **Révocation.** Retirer un membre supprime aussitôt ses clés et ses tokens ; ce qu'il a déjà récupéré reste sur son appareil, et le prochain changement de clé empêche une clé conservée d'ouvrir les versions ultérieures.

## Dépannage

| Erreur | Cause | Solution |
|-------|-------|-----|
| PRF non pris en charge | La passkey ne peut pas produire de secret PRF | L'utiliser comme clé d'approbation ; déverrouiller avec un fournisseur PRF ou un téléphone via QR |
| X25519 non pris en charge | Version du navigateur trop ancienne | Passer à Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+ |
| Déjà configuré | Un magasin existe pour l'organisation | Le gérer sur /account/config-storage |
| Token expiré | Aucune activité pendant 7 jours, ou la machine a changé de réseau | Renouvelé via la connexion ; sinon, exécuter `rdc auth login` ou `rdc vault enable` |
| La configuration est revenue dans une version plus ancienne | Le serveur a renvoyé une copie plus ancienne que celle que cet appareil avait déjà vue | Réessayer, et le signaler si cela persiste |
| Impossible de retirer le dernier membre | Cela verrouillerait le magasin définitivement | Ajouter d'abord un autre membre |
| Approbation refusée | La commande a changé après l'approbation, ou l'approbation a déjà été utilisée | Relancer la commande et l'approuver |

## Voir aussi

- [Modèle de sécurité](/fr/docs/security-model), qui peut voir quoi, portée des clés, approbations et récupération
- [Console web](/fr/docs/web-console), déverrouillage dans le navigateur et exécution de commandes
- [Proxy et Executor](/fr/docs/proxy-and-executor), comment le service de commandes exécute une commande
