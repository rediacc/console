---
title: Proxy ed executor
description: Come i comandi del browser e dei thin client vengono eseguiti tramite un servizio di comando che dimostra la propria identità e vede solo ciò che serve a ogni comando
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: it
sourceHash: "4fcfedce94f27ac6"
sourceCommit: "a084c802ff374ed7b66ac79a1a6bf0f82657d717"
---

# Proxy ed executor

Per impostazione predefinita, `rdc` gira sulla macchina dell'operatore con la sua configurazione e le sue chiavi SSH e si connette direttamente ai server. Il modello proxy lo divide in due: un thin client e un **servizio di comando** (l'executor) che esegue il lavoro. Il pulsante Run della [console web](/it/docs/web-console) e il flag `--proxy` della CLI sono entrambi thin client e parlano lo stesso protocollo.

## Intento del comando

Un thin client invia l'identificatore del comando (il suo percorso nel contratto della CLI, per esempio `repo up`) e i suoi parametri. Il servizio di comando risolve il comando nello stesso contratto e lo esegue sulla propria connessione SSH. L'output torna al client in streaming.

Il servizio di comando è la CLI avviata come server con `rdc serve`, in una di due collocazioni:

- **`--mode daemon`** gira su un host controllato dall'organizzazione e si registra come qualsiasi CLI (vedi [Registrazione e sincronizzazione](/it/docs/config-storage-sync)). SSH non esce mai dalla rete dell'organizzazione, e nessun sistema Rediacc vede un segreto. Richiede `REDIACC_TOKEN` impostato su un token di account con ambiti `proxy:exec` e `audit:write`, creato da un proprietario o amministratore, e ascolta su `127.0.0.1` salvo diversa indicazione di `--host`. Un indirizzo diverso dal loopback viene rifiutato a meno che non siano indicati `--tls-cert` e `--tls-key`: in quel caso il daemon serve HTTPS, così i bearer token non attraversano mai una rete in chiaro.
- **`--mode container`** gira in un container con chiave dell'organizzazione ospitato per regione. Non possiede alcuna chiave di configurazione e riceve solo ciò che serve a ogni comando.

## Sessioni ospitate

Il servizio di comando ospitato non riceve mai la chiave dell'organizzazione.

1. **Identità dimostrata.** Il servizio firma la propria offerta di sessione, e il browser o la CLI verificano la firma rispetto a chiavi incorporate nel client. Un'offerta riscritta non supera il controllo e non le viene inviato nulla.
2. **Sessione vincolata.** Il materiale inviato per una sessione, un'organizzazione e una destinazione non si apre in un'altra.
3. **Materiale per comando.** Per ogni comando il client invia il comando, la sua approvazione e solo i segreti che servono, come l'indirizzo e la chiave SSH della macchina di destinazione. Il servizio li scarta quando il comando termina.
4. **Output sigillato.** L'output torna cifrato, quindi il server account e l'edge trasportano solo testo cifrato.
5. **Limiti.** Una sessione termina dopo 30 minuti di inattività, dopo 8 ore al massimo, e quando la configurazione si blocca nel browser.

Una sessione appartiene a un grant e a un team. Un utente in due team ottiene due sessioni con due configurazioni, e la configurazione di un team non viene mai servita all'altro. Un grant dura 30 minuti dall'ultimo utilizzo. Quando l'executor non riconosce più una sessione (`EXECUTOR_SESSION_UNKNOWN`, per esempio dopo un riavvio), la CLI ne apre una nuova e ripete il comando una volta.

Ogni comando pericoloso porta un'approvazione firmata dalla chiave di approvazione del membro per esattamente quel comando, e il servizio esegue ogni approvazione una sola volta. Il lavoro senza presidio, come le routine pianificate e le concessioni agli agenti, riceve solo le macchine e i repository approvati per esso. Un dato di runtime locale all'host in una configurazione non raggiunge mai il servizio.

## Modifiche alla configurazione

Un comando che modifica la configurazione, come `repo create`, `repo fork` o `repo delete`, salva la modifica nell'archivio di configurazione prima di toccare una macchina. Il servizio ospitato la invia con l'accesso in scrittura del grant stesso, entro ciò che il team del membro può modificare, e una modifica concorrente da un altro dispositivo viene unita e ritentata. Quando la modifica non può essere salvata, il comando si ferma prima di qualsiasi operazione sulle macchine e segnala `CONFIG_WRITE_UNAVAILABLE` o `CONFIG_WRITE_FAILED`, così non esiste alcun volume o fork privo di una voce di configurazione. Un timeout o un flusso interrotto non rimuove mai la voce di un repository il cui job potrebbe essere ancora in esecuzione. Un comando che modifica dati fallisce anche con `AUDIT_UNAVAILABLE` quando il suo evento di audit non può essere consegnato.

## Cosa può passare da un proxy

Ogni comando del contratto porta un flag `proxyCapable`, e il servizio di comando lo applica a prescindere da ciò che invia il client.

| Tipo di comando | Compatibile con il proxy |
|---|:---:|
| Piano macchina, non interattivo (deploy, backup, stato, log) | Sì |
| Piano configurazione (la console web li instrada al proprio editor di configurazione) | No |
| Interattivo (terminali, sessioni VS Code) | No, non c'è un TTY |
| Trasferimenti lato client come `rdc repo sync` | No, l'executor non ha accesso ai file del client |

La console web legge lo stesso flag per decidere se un comando ha un pulsante Run.

## Macchine note e accesso

Il servizio di comando rifiuta una macchina senza identità host registrata (`SSH_HOST_KEY_UNPINNED`). Registrala una volta con `rdc machine scan-keys <machine>`, oppure conferma l'impronta nella console web. Pass delle macchine, restrizioni sugli indirizzi di origine e relativi errori sono in [Accesso e pass delle macchine](/it/docs/proxy-and-executor-access).

## Job

Ogni comando del piano macchina viene eseguito come job sulla macchina, quindi una connessione interrotta non ferma mai il lavoro. Un job breve restituisce il risultato nella stessa richiesta, uno più lungo restituisce un id di job su cui fare polling o attendere. Vedi [Job, ticket e polling](/it/docs/proxy-and-executor-jobs).

## Correlati

- [Console web](/it/docs/web-console)
- [Archivio di configurazione](/it/docs/config-storage)
- [Modello di sicurezza](/it/docs/security-model)
