---
title: Proxy ed executor
description: Come i comandi del browser e dei thin client vengono eseguiti tramite un servizio di comando che dimostra la propria identità prima che gli venga inviato qualcosa
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: it
sourceHash: "fdd407b762b26c62"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Proxy ed executor

Per impostazione predefinita, `rdc` gira sulla macchina dell'operatore con la sua configurazione e le sue chiavi SSH e si connette direttamente ai server. Il modello proxy lo divide in due: un thin client e un **servizio di comando** (l'executor) che esegue il lavoro. Il pulsante Run della [console web](/it/docs/web-console) e il flag `--proxy` della CLI sono entrambi thin client e parlano lo stesso protocollo.

## Intento del comando

Un thin client invia l'identificatore del comando (il suo percorso nel contratto della CLI, per esempio `repo up`) e i suoi parametri. Il servizio di comando risolve il comando nello stesso contratto e lo esegue sulla propria connessione SSH. L'output torna al client in streaming.

Il servizio di comando è la CLI avviata come server con `rdc serve`, in una di due collocazioni:

- **`--mode daemon`** gira su un host controllato dall'organizzazione e si registra come qualsiasi CLI (vedi [Registrazione e sincronizzazione](/it/docs/config-storage-sync)). SSH non esce mai dalla rete dell'organizzazione, e nessun sistema Rediacc vede un segreto. Richiede `REDIACC_TOKEN` impostato su un token di account con ambiti `proxy:exec` e `audit:write`, creato da un proprietario o amministratore, e ascolta su `127.0.0.1` salvo diversa indicazione di `--host`. Un indirizzo diverso dal loopback viene rifiutato a meno che non siano indicati `--tls-cert` e `--tls-key`: in quel caso il daemon serve HTTPS, così i bearer token non attraversano mai una rete in chiaro.
- **`--mode container`** gira in un container che Rediacc ospita in ogni regione, con uno separato per ogni organizzazione. Non conserva alcuna chiave di configurazione. Apre parti della configurazione nella sua memoria di lavoro mentre lavora: [che cosa apre, e per quanto tempo](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Sessioni ospitate

Il servizio di comando ospitato non riceve mai la chiave dell'organizzazione.

1. **Identità dimostrata.** Il servizio firma la propria offerta di sessione, e il browser o la CLI verificano la firma rispetto a chiavi incorporate nel client. Un'offerta riscritta non supera il controllo e non le viene inviato nulla.
2. **Sessione vincolata.** Il materiale inviato per una sessione, un'organizzazione e una destinazione non si apre in un'altra.
3. **Chiavi per parti della configurazione.** Per ogni comando il client invia il comando, la sua approvazione e le chiavi delle parti della configurazione che il servizio apre per esso. Il servizio trattiene queste parti finché il comando non è terminato. La chat IA, le esecuzioni pianificate e l'MCP remoto hanno [regole proprie](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Output sigillato.** L'output torna cifrato, quindi il server account e l'edge trasportano solo testo cifrato.
5. **Limiti.** Una sessione termina dopo 30 minuti di inattività, dopo 8 ore al massimo, e quando la configurazione si blocca nel browser.

Una sessione appartiene a un grant e a un team. Un utente in due team ottiene due sessioni con due configurazioni, e la configurazione di un team non viene mai servita all'altro. Un grant dura 30 minuti dall'ultimo utilizzo. Quando l'executor non riconosce più una sessione (`EXECUTOR_SESSION_UNKNOWN`, per esempio dopo un riavvio), la CLI ne apre una nuova e ripete il comando una volta.

Ogni comando pericoloso porta un'approvazione firmata dalla chiave di approvazione del membro per esattamente quel comando, e il servizio esegue ogni approvazione una sola volta. Il lavoro senza presidio, come le routine pianificate e i grant di agente, riceve le macchine e i repository approvati per esso, con la chiave SSH, le impostazioni e la parte di stato della configurazione.

## Modifiche alla configurazione

Un comando che aggiunge un repository alla configurazione, come `repo create` o `repo fork`, salva la modifica nell'archivio di configurazione prima di toccare una macchina. `repo delete` agisce prima sulla macchina e modifica la configurazione dopo. Se quella modifica non può essere salvata, la voce resta, e un secondo `rdc repo delete` senza `--proxy` la sistema. Il servizio ospitato non possiede alcuna chiave con cui si possa salvare una configurazione. Restituisce la modifica, e il browser o `rdc` la controlla e la salva, entro ciò che il team del membro può modificare. Una modifica concorrente da un altro dispositivo viene unita e ritentata. Una modifica fatta tramite MCP remoto attende, sigillata, finché una persona non la approva nel browser. Quando un nuovo repository non può essere salvato, il comando si ferma prima di qualsiasi operazione sulle macchine e segnala `CONFIG_WRITE_UNAVAILABLE` o `CONFIG_WRITE_FAILED`, così non esiste alcun volume o fork privo di una voce di configurazione. Un timeout o un flusso interrotto non rimuove mai la voce di un repository il cui job potrebbe essere ancora in esecuzione. Un comando che modifica dati fallisce anche con `AUDIT_UNAVAILABLE` quando il suo evento di audit non può essere consegnato.

## Cosa può passare da un proxy

Ogni comando del contratto porta un flag `proxyCapable`, e il servizio di comando lo applica a prescindere da ciò che invia il client.

| Tipo di comando | Compatibile con il proxy |
|---|:---:|
| Piano macchina, non interattivo (deploy, backup, stato, log) | Sì |
| Piano configurazione, contrassegnati nel contratto per l'uso remoto (come `config show`, `config set`, `machine add`) | Sì |
| Piano configurazione, non contrassegnati (come `config edit`; la console web li instrada al proprio editor di configurazione) | No |
| Interattivo (terminali, sessioni VS Code) | No, non c'è un TTY |
| Trasferimenti lato client come `rdc repo sync` | No, l'executor non ha accesso ai file del client |

La console web legge lo stesso flag per decidere se un comando ha un pulsante Run.

## Approvazione con passkey tramite `--proxy`

Quando un comando richiede una passkey, per esempio per modificare un'app originale, `rdc --proxy` stampa il link della pagina di approvazione, un codice QR e un codice di corrispondenza, poi attende. La pagina mostra lo stesso codice di corrispondenza; i due vanno confrontati prima di confermare. L'approvazione vale esattamente per questo comando, che viene poi eseguito una volta. Un comando che pone una domanda termina senza modificare nulla. Un sì avvia una nuova esecuzione con una propria approvazione. Alcuni comandi non si possono approvare in questo modo e vengono rifiutati, tra cui quelli che non nominano un server, come i comandi su un cluster o un datastore, e `rdc repo migrate`. A un agente IA o a uno script senza terminale non viene chiesto nulla.

## Macchine note e accesso

Il servizio di comando rifiuta una macchina senza identità host registrata (`SSH_HOST_KEY_UNPINNED`). Registrala una volta con `rdc machine scan-keys <machine>`, oppure conferma l'impronta nella console web. Pass delle macchine, restrizioni sugli indirizzi di origine e relativi errori sono in [Accesso e pass delle macchine](/it/docs/proxy-and-executor-access).

## Job

Ogni comando del piano macchina viene eseguito come job sulla macchina, quindi una connessione interrotta non ferma mai il lavoro. Un job breve restituisce il risultato nella stessa richiesta, uno più lungo restituisce un id di job su cui fare polling o attendere. Vedi [Job, ticket e polling](/it/docs/proxy-and-executor-jobs).

## Correlati

- [Console web](/it/docs/web-console)
- [Archivio di configurazione](/it/docs/config-storage)
- [Modello di sicurezza](/it/docs/security-model)
