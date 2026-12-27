---
title: Référence des outils MCP
description: Tous les outils proposés par les serveurs MCP de Rediacc, avec leur description et leur caractère destructeur, ainsi que des exemples de conversations d'agent.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: fr
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "dd7415b5bdfc94599c856345b9e87ba49d1dae92"
---

Les deux serveurs MCP puisent leurs outils dans un même registre. Le serveur distant propose tous les outils sauf ceux réservés au local, et le serveur local les propose tous. Un outil destructeur modifie ou supprime des données. Pour un dépôt grand, le serveur local demande d'abord une confirmation à l'humain. Le serveur distant demande son approbation dans le portail lorsque cette fonction est activée, et indique sinon la commande que l'humain peut exécuter. Une autorisation en lecture seule masque entièrement les outils destructeurs.

## Exemples de conversations

- **Vérifier une machine.** « Quel est l'état de la machine de production ? » L'agent appelle `machine_status` et obtient les détails de connexion, les conteneurs, les services, les dépôts et l'usage des ressources.
- **Déployer.** « Déploie gitlab sur la machine de préproduction. » L'agent appelle `repo_up` avec les noms du dépôt et de la machine.
- **Suivre une tâche longue.** « Restaure la sauvegarde de nextcloud de la nuit dernière. » L'agent appelle `backup_restore`, puis `job_wait` (jusqu'à 50 secondes par appel) et `job_logs` jusqu'à la fin de la tâche.
- **Déboguer.** « Le dépôt nextcloud est lent. » L'agent appelle `machine_health`, `machine_containers` et `repo_logs`, puis propose une correction.

## Outils distants et locaux

<!-- >>> translated-table: mcp-tools -->

| Outil | Destructif | Description |
|---|---|---|
| `advisory_check` | non | Exécuter la sonde d'un avis sur chaque conteneur en cours d'exécution des dépôts nommés (sur tous les dépôts de la configuration si aucun n'est nommé) et afficher un verdict par conteneur : `exposed`, `vulnerable-unreachable`, `unaffected` ou `unknown`. |
| `advisory_list` | non | Lister les avis sélectionnés du flux signé du serveur de compte et des fichiers de flux importés avec rdc advisory import. |
| `advisory_show` | non | Afficher un avis sélectionné : gravité, indicateur KEV, identifiants de source, composants, spécification de la sonde et sa publication. |
| `backup_browse` | non | Lister les fichiers que contient un dépôt. |
| `backup_cancel` | non | Annuler une sauvegarde en cours sur une machine distante. |
| `backup_check` | non | Vérifier que l'instantané le plus récent de ce dépôt provenant de sa machine s'ouvre avec la phrase secrète, en restaurant un fichier. |
| `backup_immutability_show` | non | Afficher la fenêtre de suppression différée en vigueur. |
| `backup_list` | non | Lister les artefacts de sauvegarde d'une machine. |
| `backup_manifests` | non | Lister les manifestes d'instantanés de sauvegarde enregistrés sur le serveur, chacun avec le dépôt et la machine dont il provient. |
| `backup_reconcile` | oui | Remettre le registre des octets stockés d'un dépôt à ce que le stockage contient (ne supprime jamais de données de sauvegarde). |
| `backup_repair` | oui | Renvoyer, depuis la copie de cette machine, les données de sauvegarde que le stockage a perdues ou qu'il détient corrompues. |
| `backup_restore` | oui | Transformer un artefact de sauvegarde en dépôt actif. |
| `backup_retention` | non | Afficher la politique de rétention des instantanés appliquée par le serveur. |
| `backup_retention_preview` | non | Afficher les instantanés que le prochain nettoyage supprimerait et l'espace qu'il libérerait. |
| `backup_run` | non | Lancer une sauvegarde immédiatement. |
| `backup_snapshot` | non | Envoyer un instantané de sauvegarde : tout la première fois, puis uniquement ce qui a changé. |
| `backup_status` | non | Afficher l'état des sauvegardes et du minuteur sur une machine distante. |
| `backup_strategy_list` | non | Lister toutes les stratégies de sauvegarde. |
| `backup_strategy_show` | non | Afficher le détail d'une stratégie de sauvegarde. |
| `backup_toc-key_sync` | oui | Installer la clé de listage du dépôt sur sa machine, ou en remplacer une différente. |
| `backup_undelete` | non | Annuler la suppression différée d'un instantané avant qu'elle ne prenne effet. |
| `backup_usage` | non | Afficher le quota de stockage des sauvegardes, les octets stockés et l'usage par dépôt. |
| `backup_verify` | non | Vérifier l'ancre de sauvegarde d'un dépôt par rapport au stockage de sauvegarde. |
| `blueprint_list` | non | Lister les applications qui peuvent être installées, avec ce que chacune fait et ce dont elle a besoin. |
| `blueprint_show` | non | Afficher ce dont une application a besoin, les questions qu'elle pose et la commande qui l'installe. |
| `cluster_snapshot_list` | non | Lister les instantanés de groupe du cluster. |
| `cluster_status` | non | Lister tous les clusters, ou afficher la configuration complète d'un cluster à partir de son nom. |
| `config_access_list` | non | Lister les clés d'accès de la configuration. |
| `config_prune` | oui | Retirer le superflu du fichier de configuration local `~/.config/rediacc/<config>.json`. |
| `config_reconcile` | oui | Reconstruire le registre d'état local à partir de ce que la machine signale. |
| `config_show` | non | Afficher le détail de la configuration actuelle. |
| `datastore_list` | non | Lister les datastores nommés, où ils sont rattachés et ce qu'ils contiennent. |
| `datastore_snapshot_list` | non | Lister les instantanés d'un datastore. |
| `datastore_status` | non | Afficher un datastore : son backend, son rattachement, son usage, ses dépôts et ses instantanés. |
| `feedback_list` | non | Lister les rapports de retour visibles pour cette machine : id, empreinte courte, statut et dates. |
| `feedback_report` | non | Construire un rapport à partir de la dernière commande en échec (--last), d'une commande enregistrée (`--command <n>`) ou d'un simple message, afficher exactement ce qui serait envoyé, puis l'envoyer après confirmation. |
| `feedback_show` | non | Afficher un rapport de retour par son id (ou un préfixe unique), avec son statut, son nombre d'occurrences et ses dates. |
| `incident_status` | non | Lister les incidents de l'organisation, ou en afficher un avec son périmètre, sa fenêtre, ses étapes par machine et les horloges des échéances d'alerte précoce, de notification et de rapport final. |
| `job_cancel` | oui | Annuler une tâche détachée en cours d'exécution. |
| `job_dismiss` | oui | Abandonner localement des tickets de tâche : leurs étapes dues sont abandonnées et le ticket n'apparaît plus. |
| `job_gc` | oui | Supprimer les tâches terminées et leurs journaux. |
| `job_list` | non | Lister les tâches détachées d'une machine, de la plus récente à la plus ancienne. |
| `job_logs` | non | Rejouer ou suivre le journal d'événements d'une tâche détachée. |
| `job_status` | non | Afficher l'état d'une tâche détachée. |
| `job_wait` | non | Attendre jusqu'à 50 s la fin d'une tâche. |
| `legal_credits` | non | Afficher le solde de crédits restant de ce compte. |
| `legal_terms` | non | Afficher les liens vers les documents juridiques dans la langue des textes de consentement avec les liens anglais faisant foi, la version en vigueur des Conditions d'utilisation avec sa somme de contrôle et l'URL d'archive, l'acceptation enregistrée (depuis le serveur de compte une fois connecté, depuis cette configuration en mode anonyme) et l'entité contractante. |
| `machine_access_show` | non | Afficher les clés d'accès liées à une machine et les plages que chacune y résout. |
| `machine_add` | non | Enregistrer une machine existante joignable en SSH. |
| `machine_containers` | non | Lister les conteneurs Docker d'une machine. |
| `machine_converge` | oui | Redémarrer, un dépôt à la fois, chaque démon de dépôt encore sur un ancien agencement du runtime, pour qu'il passe au courant. |
| `machine_deprovision` | oui | Détruire une machine provisionnée dans le cloud et la retirer de la configuration. |
| `machine_gpu_list` | non | Lister les GPU détectés sur une machine, les noms de périphériques CDI définis par ses spécifications et les dépôts auxquels chaque périphérique est accordé. |
| `machine_health` | non | Vérifier la santé d'une machine pour les pipelines CI/CD. |
| `machine_infra_show` | non | Afficher la configuration d'infrastructure d'une machine (domaine de base, IP publiques, ports) et les paramètres TLS partagés (e-mail du certificat, jeton DNS CF). |
| `machine_infra_tls_status` | non | Afficher l'inventaire des certificats en cache. |
| `machine_list` | non | Lister les machines. |
| `machine_provision` | oui | Provisionner une nouvelle machine chez un fournisseur cloud avec OpenTofu. |
| `machine_prune` | oui | Retirer d'une machine les ressources de datastore orphelines et les instantanés obsolètes. |
| `machine_remove` | oui | Retirer une machine de la configuration. |
| `machine_repos` | non | Lister les dépôts déployés sur une machine. |
| `machine_restart-services` | oui | Redémarrer les services Rediacc d'une machine qui exécutent encore une version remplacée, un à la fois, en confirmant que chacun exécute la nouvelle version avant de passer au suivant. |
| `machine_scan-keys` | oui | Enregistrer les clés d'hôte SSH de la machine dans la configuration, à la place de celles qu'elle contient. |
| `machine_services` | non | Lister les services gérés par Rediacc sur une machine (nom, état, sous-état, nombre de redémarrages, mémoire, dépôt résolu en nom avec l'original dans repository_guid). |
| `machine_setup` | oui | Terminer l'intégration d'une machine : installer l'agent serveur Rediacc et la préparer à héberger des dépôts. |
| `machine_status` | non | Obtenir les détails de connexion (IP, utilisateur, port, datastore), les informations système, les conteneurs (dépôt résolu en nom, original dans repository_guid, domaine, autoRoute), les services (dépôt résolu en nom), les dépôts (nom résolu depuis le GUID, original dans guid) et l'usage des ressources d'une machine. |
| `provider_add` | non | Ajouter un fournisseur cloud. |
| `provider_list` | non | Lister les fournisseurs cloud configurés pour le provisionnement de machines. |
| `provider_remove` | oui | Supprimer la configuration d'un fournisseur cloud. |
| `repo_admin_fsck` | non | Valider les références de la configuration (branches/HEAD) par rapport aux objets présents sur une machine et signaler les références pendantes et les commits orphelins. |
| `repo_cat` | non | Lire sur stdout une fenêtre bornée d'un fichier d'un dépôt (les diagnostics vont sur stderr). |
| `repo_checkout` | oui | Cloner instantanément un commit immuable (ou la pointe d'une branche) dans un nouveau fork de travail inscriptible et y pointer HEAD. |
| `repo_commit` | non | Figer un fork de travail monté en un nouveau commit immuable (comme avec git). |
| `repo_create` | oui | Créer un nouveau dépôt. |
| `repo_delete` | oui | Supprimer un dépôt : un original est conservé au moins sept jours et peut être rétabli ; un fork est supprimé immédiatement. |
| `repo_deleted_list` | non | Lister les dépôts supprimés que des machines conservent encore, avec la machine, le nom, le GUID, la taille et la date au plus tôt à laquelle chacun est supprimé définitivement. |
| `repo_diff` | non | Diff au niveau des fichiers, façon git, entre deux dépôts forkés. |
| `repo_down` | oui | Arrêter les conteneurs Docker d'un dépôt (exécute Rediaccfile down). |
| `repo_exec` | oui | Exécuter une commande dans un conteneur d'un dépôt. |
| `repo_flows` | non | Lister les flux réseau enregistrés pour un dépôt sur une fenêtre de temps : heure, processus, destination, octets sortants et entrants, ainsi que l'ASN et le pays de la destination quand ils sont connus. |
| `repo_fork` | oui | Créer un fork quasi instantané d'un dépôt avec un NOUVEAU GUID et son propre réseau (copie entièrement indépendante). |
| `repo_gc` | oui | Ramasse-miettes par accessibilité : supprimer les objets de commit immuables d'une machine qu'aucune branche ni HEAD n'atteint. |
| `repo_health` | non | Exécuter les vérifications health() du Rediaccfile d'un dépôt et sortir avec 0 (ok), 1 (avertissement) ou 2 (erreur). |
| `repo_list` | non | Lister les dépôts d'une machine. |
| `repo_log` | non | Afficher l'historique des commits accessible depuis le commit courant d'un fork de travail (ou une référence de commit), en parcourant la chaîne de parents enregistrée par 'rdc repo commit'. |
| `repo_logs` | non | Afficher les journaux applicatifs des conteneurs d'un dépôt. |
| `repo_merge` | oui | Fusionner, en respectant le cycle de vie, un commit ou fork source dans un fork de travail cible. |
| `repo_migrate` | oui | Déplacer un dépôt et ses forks vers une autre machine avec un bref arrêt ; l'ancienne machine conserve les anciens disques au moins sept jours. |
| `repo_opens` | non | Lister les ouvertures de fichiers enregistrées pour un dépôt sur une fenêtre de temps : heure, processus et chemin, les chemins sensibles étant signalés. |
| `repo_own-port` | non | Attribuer à un port d'une application son propre numéro sur la machine. |
| `repo_pull` | oui | Récupérer un dépôt depuis une autre machine. |
| `repo_push` | oui | Envoyer la sauvegarde d'un dépôt vers le stockage ou directement vers une autre machine. |
| `repo_replicate` | non | Provisionner des réplicas en lecture d'un dépôt. |
| `repo_replicate_remove` | oui | Supprimer tous les ensembles de réplicas d'un dépôt : effacer leurs objets k8s générés (limités par étiquette), abandonner leurs datastores forkés, supprimer leur instantané et oublier l'état. |
| `repo_replicate_status` | non | Afficher les ensembles de réplicas gérés : réplicas, nœuds hôtes, datastores forkés, instantané et horodatages de rafraîchissement. |
| `repo_secret_get` | non | Afficher l'empreinte SHA-256 d'un secret. |
| `repo_secret_list` | non | Lister les clés et les modes des secrets (jamais les valeurs, jamais les empreintes). |
| `repo_status` | non | Obtenir l'état d'un dépôt (état du montage, démon Docker actif, nombre de conteneurs, usage disque). |
| `repo_trim` | oui | Récupérer l'espace du pool de datastore à partir des dépôts montés (à chaud, sans interruption). |
| `repo_undelete` | non | Rétablir un dépôt supprimé dont la machine conserve encore le disque, par son nom ou son GUID, avec @machine lorsque plusieurs machines le conservent. |
| `repo_up` | oui | Déployer ou mettre à jour un dépôt (exécute les étapes up() du Rediaccfile, démarre ce qui n'est pas en cours d'exécution). |

<!-- <<< translated-table -->

## Outils réservés au local

Ces outils lisent le disque de l'appelant, seul `rdc mcp serve` les propose.

<!-- >>> translated-table: mcp-tools-local -->

| Outil | Destructif | Description |
|---|---|---|
| `cluster_kubeconfig` | non | Récupérer en SSH le kubeconfig du nœud de contrôle du cluster et le mettre en cache localement (0600) pour kubectl. |
| `config_audit_log` | non | Lire le journal d'audit des modifications faites via cette configuration. |
| `config_audit_verify` | non | Vérifier que la chaîne de hachage du journal d'audit n'a pas été altérée. |
| `config_current` | non | Afficher la configuration active : nom, fichier, serveur et canal résolus, état du jeton. |
| `config_list` | non | Lister tous les fichiers de configuration. |
| `forensics_verify` | non | Recalculer la chaîne de hachage des fichiers journaliers d'audit et les chaînes de lots forensiques signés d'un répertoire de preuves (un répertoire d'export de rdc incident), puis lister chaque trou et chaque modification. |
| `incident_export` | non | Écrire la fenêtre de l'incident dans un répertoire : l'enregistrement de l'incident avec ses horloges, la chronologie fusionnée, les agrégats d'octets sortants, le manifeste brut de la chaîne et les fichiers bruts qu'il liste, sous leurs clés de manifeste. |
| `server_status` | non | Afficher l'état, le forfait, le certificat et l'image d'un serveur installé. |
| `version` | non | Afficher la version de la CLI, la plateforme, le canal de mise à jour et la licence active : le forfait une fois connecté, « anonymous (FREE per repository) » sans connexion et « unknown (server unreachable) » quand le serveur de compte est injoignable. |

<!-- <<< translated-table -->

## Voir aussi

- [Configuration du serveur MCP](/fr/docs/ai-agents-mcp)
- [Serveur MCP distant](/fr/docs/ai-agents-mcp-remote)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
