---
title: Riferimento degli strumenti MCP
description: Tutti gli strumenti offerti dai server MCP di Rediacc, con la descrizione e l'indicazione se sono distruttivi, più esempi di conversazioni con un agente.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: it
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "dd7415b5bdfc94599c856345b9e87ba49d1dae92"
---

Entrambi i server MCP ricavano i propri strumenti da un unico registro. Il server remoto offre tutti gli strumenti tranne quelli solo locali, mentre il server locale li offre tutti. Uno strumento distruttivo modifica o elimina dati. Per un repository grand, il server locale chiede prima conferma alla persona. Il server remoto ne chiede l'approvazione nel portale, dove la funzione è attiva, e altrimenti indica il comando che la persona può eseguire. Un grant di sola lettura nasconde del tutto gli strumenti distruttivi.

## Esempi di conversazioni

- **Controllare una macchina.** "Qual è lo stato della macchina di produzione?" L'agente chiama `machine_status` e ottiene i dettagli di connessione, i container, i servizi, i repository e l'uso delle risorse.
- **Distribuire.** "Distribuisci gitlab sulla macchina di staging." L'agente chiama `repo_up` con i nomi del repository e della macchina.
- **Seguire un job lungo.** "Ripristina il backup di nextcloud di ieri sera." L'agente chiama `backup_restore`, poi `job_wait` (fino a 50 secondi per chiamata) e `job_logs` finché il job non termina.
- **Debug.** "Il repository nextcloud è lento." L'agente chiama `machine_health`, `machine_containers` e `repo_logs`, poi suggerisce una correzione.

## Strumenti remoti e locali

<!-- >>> translated-table: mcp-tools -->

| Strumento | Distruttivo | Descrizione |
|---|---|---|
| `advisory_check` | no | Esegue la sonda di un avviso su ogni container in esecuzione dei repository indicati (su tutti i repository della configurazione se non ne è indicato nessuno) e stampa un verdetto per container: `exposed`, `vulnerable-unreachable`, `unaffected` o `unknown`. |
| `advisory_list` | no | Elenca gli avvisi curati del feed firmato del server dell'account e dei file di feed importati con rdc advisory import. |
| `advisory_show` | no | Mostra un avviso curato: gravità, il flag KEV, gli id delle fonti, i componenti, la specifica della sonda e la sua pubblicazione. |
| `backup_browse` | no | Elenca i file contenuti in un repository. |
| `backup_cancel` | no | Annulla un backup in esecuzione su una macchina remota. |
| `backup_check` | no | Verifica che lo snapshot più recente di questo repository proveniente dalla sua macchina si apra con la passphrase, ripristinando un file. |
| `backup_immutability_show` | no | Mostra la finestra di eliminazione ritardata in vigore. |
| `backup_list` | no | Elenca gli artefatti di backup di una macchina. |
| `backup_manifests` | no | Elenca i manifest degli snapshot di backup registrati sul server, ciascuno con il repository e la macchina da cui proviene. |
| `backup_reconcile` | sì | Riporta il registro dei byte archiviati di un repository a ciò che l'archivio contiene (non elimina mai dati di backup). |
| `backup_repair` | sì | Ricarica, dalla copia di questa macchina, i dati di backup che l'archivio ha perso o conserva in modo errato. |
| `backup_restore` | sì | Trasforma un artefatto di backup in un repository attivo. |
| `backup_retention` | no | Mostra la policy di conservazione degli snapshot applicata dal server. |
| `backup_retention_preview` | no | Mostra quali snapshot eliminerebbe la prossima pulizia e quanto spazio libererebbe. |
| `backup_run` | no | Esegue subito un backup. |
| `backup_snapshot` | no | Carica uno snapshot di backup: tutto la prima volta, poi solo ciò che è cambiato. |
| `backup_status` | no | Mostra lo stato dei backup e del timer su una macchina remota. |
| `backup_strategy_list` | no | Elenca tutte le strategie di backup. |
| `backup_strategy_show` | no | Mostra i dettagli di una strategia di backup. |
| `backup_toc-key_sync` | sì | Installa la chiave di elencazione del repository sulla sua macchina, oppure ne sostituisce una diversa. |
| `backup_undelete` | no | Annulla l'eliminazione ritardata di uno snapshot prima che diventi effettiva. |
| `backup_usage` | no | Mostra la quota di archiviazione dei backup, i byte archiviati e l'uso per repository. |
| `backup_verify` | no | Verifica l'ancora di backup di un repository rispetto all'archivio di backup. |
| `blueprint_list` | no | Elenca le app che si possono installare, con ciò che ognuna fa e di cui ha bisogno. |
| `blueprint_show` | no | Mostra di che cosa ha bisogno un'app, quali domande pone e il comando che la installa. |
| `cluster_snapshot_list` | no | Elenca gli snapshot di gruppo del cluster. |
| `cluster_status` | no | Elenca tutti i cluster oppure, passando il nome di un cluster, mostra la sua configurazione completa. |
| `config_access_list` | no | Elenca le chiavi di accesso della configurazione. |
| `config_prune` | sì | Rimuove il superfluo dal file di configurazione locale `~/.config/rediacc/<config>.json`. |
| `config_reconcile` | sì | Ricostruisce il contenitore di stato locale a partire da ciò che riporta la macchina. |
| `config_show` | no | Mostra i dettagli della configurazione corrente. |
| `datastore_list` | no | Elenca i datastore con nome, dove sono collegati e cosa contengono. |
| `datastore_snapshot_list` | no | Elenca gli snapshot di un datastore. |
| `datastore_status` | no | Mostra un datastore: backend, collegamento, utilizzo, repository e snapshot. |
| `feedback_list` | no | Elenca i report di feedback visibili a questa macchina: id, impronta breve, stato e date. |
| `feedback_report` | no | Crea un report dall'ultimo comando fallito (--last), da un comando registrato (`--command <n>`) o solo da un messaggio, mostra esattamente cosa verrebbe inviato e lo invia dopo la conferma. |
| `feedback_show` | no | Mostra un report di feedback tramite il suo id (o un prefisso univoco), con stato, numero di occorrenze e date. |
| `incident_status` | no | Elenca gli incidenti dell'organizzazione oppure ne mostra uno con il suo ambito, la finestra, i passaggi per macchina e gli orologi delle scadenze di preallarme, notifica e report finale. |
| `job_cancel` | sì | Annulla un job scollegato in esecuzione. |
| `job_dismiss` | sì | Abbandona in locale i ticket dei job: i passaggi dovuti vengono scartati e il ticket non compare più. |
| `job_gc` | sì | Rimuove i job terminati e i relativi log. |
| `job_list` | no | Elenca i job scollegati di una macchina, dal più recente. |
| `job_logs` | no | Riproduce o segue il log degli eventi di un job scollegato. |
| `job_status` | no | Mostra lo stato di un job scollegato. |
| `job_wait` | no | Attende fino a 50 s che un job termini. |
| `legal_credits` | no | Mostra il saldo dei crediti residuo di questo account. |
| `legal_terms` | no | Stampa i link ai documenti legali nella lingua dei testi di consenso con i link in inglese vincolanti, la versione corrente dei Termini di servizio con checksum e URL dell'archivio, l'accettazione registrata (dal server degli account dopo l'accesso, da questa configurazione in modalità anonima) e l'entità contraente. |
| `machine_access_show` | no | Mostra le chiavi di accesso associate a una macchina e gli intervalli che ciascuna vi risolve. |
| `machine_add` | no | Registra una macchina esistente raggiungibile via SSH. |
| `machine_containers` | no | Elenca i container Docker di una macchina. |
| `machine_converge` | sì | Riavvia, un repository alla volta, ogni daemon di repository ancora su un vecchio layout del runtime, così che passi a quello attuale. |
| `machine_deprovision` | sì | Distrugge una macchina di cui è stato fatto il provisioning nel cloud e la rimuove dalla configurazione. |
| `machine_gpu_list` | no | Elenca le GPU rilevate su una macchina, i nomi dei dispositivi CDI definiti dalle sue specifiche e i repository a cui ogni dispositivo è assegnato. |
| `machine_health` | no | Controlla lo stato di salute di una macchina per le pipeline CI/CD. |
| `machine_infra_show` | no | Mostra la configurazione dell'infrastruttura di una macchina (dominio base, IP pubblici, porte) e le impostazioni TLS condivise (e-mail del certificato, token DNS CF). |
| `machine_infra_tls_status` | no | Mostra l'inventario dei certificati in cache. |
| `machine_list` | no | Elenca le macchine. |
| `machine_provision` | sì | Esegue il provisioning di una nuova macchina su un provider cloud con OpenTofu. |
| `machine_prune` | sì | Rimuove da una macchina le risorse di datastore orfane e gli snapshot obsoleti. |
| `machine_remove` | sì | Rimuove una macchina dalla configurazione. |
| `machine_repos` | no | Elenca i repository distribuiti su una macchina. |
| `machine_restart-services` | sì | Riavvia i servizi Rediacc su una macchina che eseguono ancora una versione sostituita, uno alla volta, confermando che ciascuno esegua la nuova versione prima di passare al successivo. |
| `machine_scan-keys` | sì | Registra nella configurazione le chiavi host SSH della macchina, al posto di quelle già presenti. |
| `machine_services` | no | Elenca i servizi gestiti da Rediacc su una macchina (nome, stato, sotto-stato, numero di riavvii, memoria, repository risolto nel nome con l'originale in repository_guid). |
| `machine_setup` | sì | Completa l'onboarding di una macchina: installa l'agente server di Rediacc e la prepara a ospitare repository. |
| `machine_status` | no | Ottiene i dettagli di connessione (IP, utente, porta, datastore), le informazioni di sistema, i container (repository risolto nel nome, originale in repository_guid, dominio, autoRoute), i servizi (repository risolto nel nome), i repository (nome risolto dal GUID, originale in guid) e l'utilizzo delle risorse di una macchina. |
| `provider_add` | no | Aggiunge un provider cloud. |
| `provider_list` | no | Elenca i provider cloud configurati per il provisioning delle macchine. |
| `provider_remove` | sì | Rimuove la configurazione di un provider cloud. |
| `repo_admin_fsck` | no | Convalida i riferimenti della configurazione (branch/HEAD) rispetto agli oggetti presenti su una macchina e segnala riferimenti pendenti e commit orfani. |
| `repo_cat` | no | Legge su stdout una finestra limitata di un file di un repository (la diagnostica va su stderr). |
| `repo_checkout` | sì | Clona istantaneamente un commit immutabile (o la punta di un branch) in un nuovo fork di lavoro scrivibile e punta HEAD su di esso. |
| `repo_commit` | no | Congela un fork di lavoro montato in un nuovo commit immutabile (come in git). |
| `repo_create` | sì | Crea un nuovo repository. |
| `repo_delete` | sì | Elimina un repository: un originale viene conservato per almeno sette giorni e può essere recuperato; un fork viene eliminato subito. |
| `repo_deleted_list` | no | Elenca i repository eliminati che le macchine conservano ancora, con la macchina, il nome, il GUID, la dimensione e la data a partire dalla quale ciascuno viene eliminato definitivamente. |
| `repo_diff` | no | Diff a livello di file in stile git tra due repository fork. |
| `repo_down` | sì | Arresta i container Docker di un repository (esegue Rediaccfile down). |
| `repo_exec` | sì | Esegue un comando all'interno di un container di un repository. |
| `repo_flows` | no | Elenca i flussi di rete registrati per un repository in una finestra temporale: ora, processo, destinazione, byte in uscita e in entrata, più ASN e paese della destinazione quando noti. |
| `repo_fork` | sì | Crea un fork quasi istantaneo di un repository con un NUOVO GUID e una propria rete (copia completamente indipendente). |
| `repo_gc` | sì | Garbage collection per raggiungibilità: elimina da una macchina gli oggetti commit immutabili che nessun branch o HEAD raggiunge. |
| `repo_health` | no | Esegue i controlli health() del Rediaccfile di un repository e termina con 0 (ok), 1 (avviso) o 2 (errore). |
| `repo_list` | no | Elenca i repository di una macchina. |
| `repo_log` | no | Stampa la cronologia dei commit raggiungibile dal commit corrente di un fork di lavoro (o da un riferimento di commit), percorrendo la catena dei genitori registrata da 'rdc repo commit'. |
| `repo_logs` | no | Mostra i log applicativi dei container di un repository. |
| `repo_merge` | sì | Unisce, in modo sicuro per il ciclo di vita, un commit o fork di origine in un fork di lavoro di destinazione. |
| `repo_migrate` | sì | Sposta un repository e i suoi fork su un'altra macchina con un breve arresto; la vecchia macchina conserva i vecchi dischi per almeno sette giorni. |
| `repo_opens` | no | Elenca le aperture di file registrate per un repository in una finestra temporale: ora, processo e percorso, con i percorsi sensibili contrassegnati. |
| `repo_own-port` | no | Assegna a una porta di un'app un proprio numero sulla macchina. |
| `repo_pull` | sì | Scarica un repository da un'altra macchina. |
| `repo_push` | sì | Invia il backup di un repository all'archiviazione o direttamente a un'altra macchina. |
| `repo_replicate` | no | Esegue il provisioning di repliche in lettura di un repository. |
| `repo_replicate_remove` | sì | Rimuove tutti i set di repliche di un repository: elimina i loro oggetti k8s generati (limitati per etichetta), scarta i loro datastore fork, elimina il loro snapshot e dimentica lo stato. |
| `repo_replicate_status` | no | Mostra i set di repliche gestiti: repliche, nodi ospitanti, datastore fork, snapshot e orari di aggiornamento. |
| `repo_secret_get` | no | Mostra il digest SHA-256 di un segreto. |
| `repo_secret_list` | no | Elenca chiavi e modalità dei segreti (mai i valori, mai i digest). |
| `repo_status` | no | Ottiene lo stato di un repository (stato del mount, daemon Docker in esecuzione, numero di container, uso del disco). |
| `repo_trim` | sì | Recupera spazio dal pool del datastore dai repository montati (online, senza interruzioni). |
| `repo_undelete` | no | Recupera un repository eliminato il cui disco è ancora conservato dalla sua macchina, tramite il nome o il GUID, con @machine quando più di una macchina lo conserva. |
| `repo_up` | sì | Distribuisce o aggiorna un repository (esegue i passaggi up() del Rediaccfile, avvia ciò che non è in esecuzione). |

<!-- <<< translated-table -->

## Strumenti solo locali

Questi strumenti leggono il disco di chi li chiama, quindi solo `rdc mcp serve` li offre.

<!-- >>> translated-table: mcp-tools-local -->

| Strumento | Distruttivo | Descrizione |
|---|---|---|
| `cluster_kubeconfig` | no | Recupera via SSH il kubeconfig dal nodo di controllo del cluster e lo mette in cache locale (0600) per kubectl. |
| `config_audit_log` | no | Legge il log di audit delle modifiche fatte tramite questa configurazione. |
| `config_audit_verify` | no | Verifica che la catena di hash del log di audit non sia stata manomessa. |
| `config_current` | no | Mostra la configurazione attiva: nome, file, server e canale risolti, stato del token. |
| `config_list` | no | Elenca tutti i file di configurazione. |
| `forensics_verify` | no | Ricalcola la catena di hash dei file giornalieri di audit e le catene dei batch forensi firmati di una directory di prove (una directory di esportazione di rdc incident) ed elenca ogni lacuna e ogni modifica. |
| `incident_export` | no | Scrive la finestra dell'incidente in una directory: il record dell'incidente con i suoi orologi, la timeline unificata, gli aggregati dei byte in uscita, il manifest grezzo della catena e i file grezzi che elenca, sotto le chiavi del manifest. |
| `server_status` | no | Mostra lo stato, il livello, il certificato e l'immagine di un server installato. |
| `version` | no | Stampa la versione della CLI, la piattaforma, il canale di aggiornamento e la licenza attiva: il piano dopo l'accesso, "anonymous (FREE per repository)" senza accesso e "unknown (server unreachable)" quando il server degli account non è raggiungibile. |

<!-- <<< translated-table -->

## Correlati

- [Configurazione del server MCP](/it/docs/ai-agents-mcp)
- [Server MCP remoto](/it/docs/ai-agents-mcp-remote)
- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
