---
title: Stockage de configuration
description: >-
  Synchronisation chiffrée côté client des configurations, avec
  déverrouillage par passkey ou kit de récupération
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: fr
sourceHash: "585ac2591e438eac"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Stockage de configuration

Le stockage de configuration synchronise une configuration CLI entre appareils. Les configurations sont chiffrées sur l'appareil avec une clé de chiffrement de contenu (CEK) que le serveur ne détient jamais. La section [Sécurité](#security) précise exactement contre quoi cela protège, et contre quoi non.

## Méthodes de déverrouillage (emplacements de clé)

Chaque store possède une seule CEK, enveloppée indépendamment pour chaque méthode de déverrouillage, un peu comme les slots de clé LUKS. N'importe quel emplacement ouvre la même clé, et les emplacements peuvent être ajoutés ou retirés sans avoir à rechiffrer vos données :

| Méthode | Ce que c'est | Remarques |
|--------|-----------|-------|
| **Passkey** | Passkey WebAuthn avec l'extension PRF, sur cet appareil ou sur un téléphone via un code QR | L'option la plus robuste, adossée au matériel |
| **Kit de récupération** | Un code généré au format `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX`, enregistré sous forme de kit imprimé ou téléchargé | Obligatoire pour chaque membre ; le code n'est affiché que pendant l'enregistrement du kit, conservez donc le kit en lieu sûr |

Un **secret machine** n'est pas un emplacement : il enrôle une machine sans interface (voir [Enrôlement CLI sans interface](#headless-cli-enrollment)) et ne compte pas comme un moyen de déverrouiller le stockage pour une personne.

Chaque méthode alimente le même mécanisme : l'emplacement produit un secret qui se combine à un secret détenu par le serveur pour déballer la CEK. Aucune des deux moitiés ne suffit seule, et le secret de l'emplacement n'atteint jamais le serveur. Les deux secrets ont assez d'entropie pour que le serveur, qui détient la clé enveloppée et sa moitié de la clé d'enveloppement, n'ait rien à deviner hors ligne.

Les emplacements se gèrent depuis le portail, sur la page Stockage de configuration. Les organisations qui souhaitent un déverrouillage exclusivement matériel peuvent activer la politique **exiger une passkey**, qui refuse et révoque les emplacements non-passkey pour tout le store.

Le déverrouillage se fait par appareil : vous déverrouillez une fois sur un nouvel appareil, après quoi les opérations CLI quotidiennes (push/pull) fonctionnent sans toucher à une passkey ni saisir de code de récupération.

## Prérequis

- **Authentification à deux facteurs** activée sur votre compte
- Pour la méthode **passkey** : un fournisseur de passkey avec support PRF, comme une clé de sécurité FIDO2 (ex. YubiKey), iCloud Keychain, Google Password Manager, 1Password ou Dashlane, sur l'appareil ou sur un téléphone via QR
- **Navigateur** : Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+

L'exigence PRF ne s'applique qu'à l'emplacement passkey. Le kit de récupération fonctionne avec n'importe quel navigateur pris en charge.

## Configuration

1. Accédez à **Stockage de configuration** dans la barre latérale, puis cliquez sur **Configurer le stockage de configuration**
2. La liste de vérification des prérequis vérifie votre navigateur, la 2FA et l'état de la session
3. Enregistrez une passkey, puis cliquez sur **Créer l'espace de configuration**. Le fournisseur doit prendre en charge PRF : vous touchez votre clé de sécurité deux fois, une fois pour l'enregistrer et une fois pour dériver les clés de chiffrement.
   - Un **code de récupération** est généré avec le stockage et affiché une seule fois, dans un kit de récupération. Enregistrez le kit avant la création du stockage ; la configuration ne se termine pas sans lui.
4. La configuration est terminée. La CLI conserve le secret de déverrouillage dans le trousseau de votre système.

Une passkey peut être ajoutée plus tard depuis la page Config Storage.

### Téléphone via QR

Un poste de bureau sans authentificateur PRF local peut utiliser un téléphone : le navigateur affiche un code QR, le téléphone approuve la demande de passkey via WebAuthn hybride, et le résultat PRF déverrouille le stockage comme le ferait une passkey locale. L'emplacement passkey mémorise l'identifiant et le transport avec lesquels il a été enrôlé. Si un résultat PRF ne déballe pas la clé, par exemple parce qu'un téléphone a renvoyé une sortie PRF différente de celle de l'appareil qui a enrôlé la passkey, la page demande d'enrôler de nouveau la passkey au lieu d'afficher une erreur de déchiffrement. Le PRF hybride nécessite iOS 18.4+ ou un Android récent.

### Kit de récupération

Chaque membre reçoit un kit de récupération lors de son enrôlement, et la configuration ne se termine pas tant qu'il n'est pas enregistré. Le kit contient le nom du stockage, l'e-mail du compte, la date de création, le code en groupes, un QR du code et les étapes de récupération. Une vérification d'enregistrement demande les 4 derniers caractères du code, ou le scan de son QR, avant de poursuivre l'enrôlement. Il est impossible d'ignorer le kit, et conserver l'exemplaire imprimé en lieu sûr relève de la responsabilité du membre.

- Une **passkey perdue** se récupère avec le kit, puis une nouvelle passkey est enrôlée.
- Un **kit perdu** est régénéré depuis une passkey fonctionnelle ; l'ancien exemplaire imprimé cesse de fonctionner.
- **Les deux perdus** : un propriétaire ou un administrateur réajoute le membre par le transfert de membre.

### Filet de sécurité

Le serveur refuse de supprimer un emplacement, de retirer un membre ou d'accepter le départ d'un membre lorsque le stockage se retrouverait avec moins de deux détenteurs de clé et sans emplacement de récupération. Un détenteur de clé est un utilisateur distinct disposant d'un emplacement passkey ou de récupération à la génération de clé actuelle ; les secrets machine et les délégations d'agent ne comptent pas. Un exemplaire imprimé perdu est invisible pour le serveur, c'est pourquoi la page Stockage de configuration conseille un second détenteur de clé tant que le stockage n'en a qu'un. Si le dernier détenteur de clé perd à la fois la passkey et le kit, le stockage ne peut pas être récupéré.

## Compatibilité des fournisseurs PRF

| Fournisseur | Support PRF | Plateformes |
|----------|:-----------:|-----------|
| YubiKey / clés de sécurité FIDO2 | ✅ | Windows 11, macOS, Linux |
| iCloud Keychain | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | Android |
| 1Password | ✅ | Android, iOS |
| Dashlane | ✅ | Multiplateforme |
| Extension Bitwarden | ❌ | Utilisez une clé matérielle ou un autre fournisseur de passkeys |
| Windows Hello | ❌ | Non supporté |

## Enrôlement CLI sans interface

Une machine sans navigateur (un serveur, un runner CI, un démon executor) peut s'enrôler dans un store existant grâce à un secret machine :

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc config remote enable --machine-secret <id>
```

Prérequis :

- Un **secret machine** créé via le portail (le navigateur détient la clé pendant qu'il l'enveloppe sous le secret, cette étape ne peut donc pas elle-même se faire sans interface). Le portail affiche le secret `RM1-` une seule fois, avec son id ; le secret est limité à l'organisation, à une équipe ou à une configuration
- Un **token API avec le scope `config:enroll`** pour authentifier l'appel

Le secret provient de `REDIACC_MACHINE_SECRET`, sinon de l'entrée standard lorsqu'elle est redirigée, sinon d'une invite masquée ; il n'est jamais un argument de ligne de commande. L'enrôlement est une lecture : le CLI récupère les paramètres KDF publics du secret ainsi que la clé enveloppée, dérive localement le secret d'enveloppement, puis déballe la CEK sur l'appareil. Cela donne à l'appareil la capacité de déchiffrer et de synchroniser la configuration ; cela ne modifie pas le store. Révoquer le secret dans le portail empêche tout nouvel enrôlement avec lui.

## Comment les clés parviennent à votre CLI

`rdc config remote enable` (et `rdc config rotate-cek`) transmettent le secret de déverrouillage au CLI par l'intermédiaire du serveur de compte. Le CLI et le navigateur ne communiquent jamais directement : cela fonctionne donc de la même façon sur un serveur sans navigateur, sous WSL avec le navigateur côté Windows, ou depuis un téléphone.

1. Connectez d'abord le CLI avec `rdc subscription login`. Le serveur rattache la demande à ce compte.
2. Le CLI crée une demande de courte durée et affiche un lien ainsi qu'un **code d'appairage** tel que `7KQ2-M9XD-P4RT`. Le lien garde tout ce qu'il transporte après le `#`, que les navigateurs n'envoient jamais à un serveur.
3. Ouvrez le lien dans n'importe quel navigateur connecté avec le même compte. Une demande issue d'un autre compte est refusée.
4. Saisissez le code d'appairage affiché dans votre terminal lorsque la page le demande. Le bouton de déverrouillage reste désactivé tant qu'il ne correspond pas.
5. Déverrouillez avec une passkey (sur cet appareil ou sur un téléphone via QR) ou avec le kit de récupération. Le navigateur scelle la clé pour le CLI, et le serveur relaie un blob qu'il ne peut pas lire.
6. Le CLI déchiffre le blob, stocke le secret dans le trousseau du système (keyring) et confirme la réussite.

La demande expire au bout de 10 minutes. Appuyez sur **Ctrl+C** dans le CLI pour l'annuler : le CLI demande au serveur de supprimer le lien, qui cesse aussitôt de fonctionner, et la page indique de relancer la commande. Si cette requête n'aboutit pas, le lien reste utilisable jusqu'à l'expiration de la demande. Si le lien est ouvert après son expiration, ou si une redirection de connexion a supprimé la partie après le `#`, relancez la commande.

Le code d'appairage est dérivé de la clé contenue dans le lien. Si quelqu'un remplace le lien par le sien, le code affiché dans votre terminal ne correspondra pas à celui attendu par la page, et rien n'est libéré.

Cela protège contre la falsification du lien et contre un relais qui remplacerait ou forgerait un blob. Cela ne protège pas contre un serveur qui livrerait un code de page modifié : la page que vous ouvrez est servie par le serveur de compte, et les clés ne sont aussi sûres que ce code. La même confiance s'applique à toutes les pages du portail qui manipulent la clé de configuration.

## Activation et lectures hors ligne

`rdc config remote enable` connecte la configuration active au store. Lorsque le store est vide, l'activation **l'amorce à partir de votre configuration locale actuelle** : les ressources locales sont poussées (push) comme première version du store, puis récupérées (pull) pour prouver l'aller-retour. Lorsque le store contient déjà du contenu, l'activation se réconcilie avec lui plutôt que de l'écraser (elle échoue en cas de divergence réelle, sauf si vous passez `--force`).

Une fois activée, la configuration conserve un **cache de lecture** complet, chiffré au repos avec le même mécanisme que n'importe quelle configuration locale, de sorte que le store reste utilisable même lorsque le serveur de compte est inaccessible :

- **Les lectures fonctionnent hors ligne.** Le contenu en cache est servi avec un avertissement d'obsolescence sur stderr, étiqueté avec la version et l'horodatage mis en cache (`cachedVersion` / `cachedAt`).
- **Les écritures nécessitent le serveur et échouent proprement.** Il n'existe pas de file d'écriture hors ligne : une écriture qui ne peut pas atteindre le serveur échoue en nommant le serveur concerné. Si une commande d'écriture a réussi, le changement est sur le serveur.
- **Les modifications concurrentes depuis deux machines** se résolvent par pull-replay-repush : le serveur n'accepte un push que par-dessus la version qu'il remplace, et le push perdant est rejoué sur la copie fraîche, de sorte qu'une modification simultanée ailleurs n'est pas écrasée.
- **Une configuration locale** (sans bloc `remote`) n'est pas concernée par tout cela et fonctionne entièrement hors ligne.

## Ce qui se synchronise

Tout dans une configuration se synchronise, y compris l'ID réseau de chaque dépôt, à l'exception de ces champs propres à l'appareil : `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, ainsi que les champs de connexion `account.accountServer` et `account.e2ePublicKey`. La connexion et la déconnexion se font par appareil.

## Versions et restauration

Le serveur conserve les 50 dernières versions de chaque configuration.

```bash
rdc config remote versions
rdc config remote restore <version>
```

Une restauration publie l'ancien contenu comme une nouvelle version par-dessus la version actuelle ; le numéro de version ne recule jamais. Chaque appareil reçoit le contenu restauré à son prochain pull, et la restauration est enregistrée dans le journal d'audit.

## Rotation de clé

Faire tourner la CEK du store la réenveloppe sous une nouvelle génération :

- **Les kits de récupération sont toujours invalidés** par la rotation, générez-en et sauvegardez-en un nouveau ensuite
- Un emplacement resté sur une ancienne génération est signalé comme obsolète plutôt que d'échouer avec une erreur de déchiffrement obscure
- Les tokens de configuration des autres membres sont révoqués, et un appareil qui détient encore l'ancienne clé est invité à se réactiver avec `rdc config remote enable`

## Gestion des membres

Le stockage de configuration est limité par organisation. Les membres sont gérés via le portail web :

- **Voir les membres** : Stockage de configuration → Membres
- **Ajouter un membre** : Actuellement via CLI uniquement (interface web prévue)
- **Supprimer un membre** : Cliquez sur le bouton de suppression sur la page Membres (nécessite 2FA + ré-authentification)

Les protections de sécurité empêchent la suppression du dernier membre actif ou de vous-même.

Les configurations du store sont en outre limitées par équipe, mais cette limitation relève du **contrôle d'accès côté serveur, pas d'un isolement cryptographique** : une seule CEK à l'échelle de l'organisation chiffre les configurations de toutes les équipes, et c'est le serveur qui impose quelles équipes un membre peut lire.

## Secrets machine

La page Secrets machine, à l'adresse **/account/config-storage/machine-secrets**, sert à donner à une machine sans interface, comme un serveur, un runner CI ou un démon d'exécution, l'accès au stockage de configuration sans passkey. Un secret machine agit comme le membre qui l'a créé.

Actions principales :

- **Créer un secret machine** demande une étiquette comme `build-server-1`. Le stockage doit d'abord être déverrouillé, car le navigateur enveloppe la clé sous le nouveau secret. Le secret `RM1-` et la commande d'enrôlement `rdc vault enable --machine-secret <id>` ne sont affichés qu'une fois, et le secret est transmis à la machine par l'entrée standard ou dans `REDIACC_MACHINE_SECRET`, jamais sur la ligne de commande.
- **Lire la liste.** Les propriétaires et les administrateurs voient tous les secrets machine du stockage, les autres membres voient les leurs, chacun avec sa dernière utilisation et son état actif ou révoqué.
- **Révoquer** met fin à un secret et aux tokens de configuration créés à partir de lui.

## Sécurité

**Ce qui est protégé.** Les configurations stockées sont confidentielles face à une compromission du stockage du serveur et face à un opérateur passif. Chaque blob est lié à son store, sa configuration, son équipe et sa version, si bien que le serveur ne peut pas substituer le blob d'une configuration à celui d'une autre, ni le modifier sans que cela se voie.

**Ce qui n'est pas protégé.** Un opérateur qui sert du code de portail malveillant peut lire la clé dans le navigateur. Un opérateur peut aussi retenir la version la plus récente face à un appareil qui ne l'a jamais vue.

| Le serveur peut | Le serveur ne peut pas |
|---|---|
| Voir les ids de configuration, les équipes, les numéros de version, les horodatages, la taille des blobs, le nombre de champs qu'une configuration engage et le type de chacun, ainsi que les adresses IP des clients | Voir les noms de machines, de dépôts ou de stores (ils sont aveuglés), ni aucune valeur de configuration |
| Refuser, retarder ou supprimer des configurations et leur historique | Servir le contenu d'une configuration comme s'il s'agissait d'une autre, ou le modifier, sans que l'appareil le détecte |
| Servir une ancienne version à un appareil qui n'en a jamais vu de plus récente | Servir au CLI une version plus ancienne qu'une autre déjà vue : le CLI la refuse |

Autres garanties :

- **Clé divisée** : le déchiffrement nécessite à la fois le secret de l'emplacement (sur l'appareil) et le secret du serveur
- **La suppression exige la connaissance** : retirer une valeur engagée d'une configuration exige de prouver que cette valeur était connue, si bien qu'un acteur à accès partiel ne peut pas retirer des champs en silence
- **Jetons rotatifs** : chaque requête fait tourner le jeton de configuration ; un jeton est lié à l'IP de sa première utilisation et expire au bout de 7 jours
- **Révocation** : supprimer un membre efface d'un coup ses emplacements de clé et ses jetons ; ce qu'il avait déjà récupéré reste sur son appareil, et une rotation de la CEK empêche une clé conservée d'ouvrir des versions ultérieures

## Dépannage

| Erreur | Cause | Solution |
|-------|-------|-----|
| PRF not supported | L'authentificateur ne dispose pas de l'extension PRF | Utilisez YubiKey, iCloud Keychain, 1Password, Dashlane ou un téléphone via QR |
| X25519 not supported | Version du navigateur trop ancienne | Mettez à jour vers Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+ |
| Already configured | Un stockage existe déjà pour votre organisation | Visitez /account/config-storage pour gérer |
| Config storage not configured | Le serveur ne dispose pas de stockage blob | Contactez votre administrateur pour configurer R2/RustFS |
| Token expired | Aucune activité pendant 7 jours, ou la machine a changé de réseau | Renouvelé automatiquement via la connexion ; si aucune connexion n'est enregistrée, exécutez `rdc subscription login` ou `rdc config remote enable` |
| Config came back at an older version | Le serveur a renvoyé une copie plus ancienne que celle déjà vue par cet appareil | Rien n'a changé localement ; réessayez, et signalez-le si cela persiste |
| Cannot remove last member | Verrouillerait le stockage de façon permanente | Ajoutez d'abord un autre membre |
| Stale slot | L'emplacement date d'avant la dernière rotation de clé | Réajoutez l'emplacement (le kit de récupération doit être régénéré après chaque rotation) |

## Voir aussi

- [Modèle de sécurité](/fr/docs/security-model), qui peut voir quoi, portée des clés, agents et ce qui est récupérable
- [Console Web](/fr/docs/web-console), déverrouiller le store dans le navigateur pour exécuter des commandes
- [Proxy et executor](/fr/docs/proxy-and-executor), comment la clé déverrouillée est accordée à un executor
