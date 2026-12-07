---
title: Segreti, redazione e fork per gli agenti AI
description: Come la precondizione --current, i segnaposto di redazione e i segreti per repository impediscono a un agente AI di leggere o sostituire le credenziali, e cosa eredita comunque un fork.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: it
sourceHash: "82a6cbde3627f10a"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

Le modifiche sensibili seguono la regola di `passwd(1)`: per cambiare un segreto bisogna dimostrare di conoscere il valore attuale. Persone e agenti passano dallo stesso controllo, senza scorciatoie da tastiera. Inoltre i segreti vengono oscurati in lettura, così un agente può seguire un valore senza vederlo.

## La precondizione `--current`

1. Chi chiama fornisce il valore attuale in chiaro con `--current "$OLD"`.
2. La CLI ne calcola l'hash e lo confronta con il digest del valore memorizzato.
3. Se coincidono, la modifica viene scritta. Se non coincidono, viene rifiutata e registrata nell'audit.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current "$OLD_CF_TOKEN" --new -
```

`--new -` legge il nuovo valore da stdin, così non finisce nella cronologia della shell né nell'elenco dei processi. In questo esempio il vecchio valore resta sulla riga di comando e nell'elenco dei processi. `--current -` lo legge invece da stdin, ma in una sola chiamata solo uno dei due può usare stdin, quindi il nuovo valore occupa quel posto, perché il vecchio smette di valere appena la modifica viene applicata. La stessa forma con `-` funziona per `--value` in `rdc repo secret set`.

Un agente che non ha mai avuto il vecchio valore non può superare il controllo. Il controllo impedisce la rotazione silenziosa, impedisce di cercare il testo in chiaro per tentativi (la risposta con il digest non ne contiene) e individua l'impostazione di un valore di prova da una shell di produzione.

Per ruotare senza il vecchio valore, una persona davanti a un terminale interattivo esegue `rdc config field rotate --pointer <pointer> --new <value>`, oppure passa `--rotate-secret` a `rdc repo secret set`. Agenti e script senza terminale hanno comunque bisogno di `--current`.

Per elencare i campi che chi chiama deve trattare come sensibili, esegui `rdc config field list --sensitive --output json`. Restituisce ogni template di puntatore e il suo tipo (`secret`, `credential`, `pii` o `identifier`).

### Suggerimenti sull'azione successiva

Una precondizione fallita restituisce un oggetto `errors[].next` nell'envelope JSON. Un agente riporta `next.options[].run` alla lettera alla persona invece di inventare un comando. L'opzione di rotazione è pensata per essere eseguita dalla persona, e all'agente viene rifiutata. La struttura dei campi è descritta in [Output JSON](/it/docs/ai-agents-json-output#structured-next-action-hints).

## Redazione

Le letture come `config show`, `config field get` e `config edit --dump --redacted` restituiscono segnaposto per i campi segreti:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Il suffisso di 8 caratteri è un digest breve. Permette di distinguere due valori e non può essere invertito. `--reveal` funziona solo per una persona su un terminale interattivo. Gli agenti vengono rifiutati, e ogni concessione o rifiuto viene registrato nell'audit.

## Cosa Rediacc non isola

Un fork è un clone copy-on-write del disco del genitore. Codice, dati e file `.env` sono identici nel fork. Una credenziale di lunga durata per un servizio di terze parti (una chiave di pagamento, una chiave di accesso cloud) all'interno del repository è quindi leggibile da un agente che lavora nel fork, e il servizio di terze parti non distingue il fork dalla produzione.

| Confine | Responsabile |
|---|---|
| Dati del repository, ambito di accesso, protezioni per gli agenti, registro di audit, iniezione dei segreti al momento del deploy | Rediacc |
| Codice dell'applicazione che usa i segreti e credenziali incorporate in un'immagine | Sviluppatore del repository |

La mitigazione integrata sono i [segreti per repository](/it/docs/repositories-secrets). Vivono separati dal disco del repository e non vengono copiati in un fork, quindi un fork si avvia con una mappa dei segreti vuota. Li protegge lo stesso controllo `--current`. Un file compose di un repository non può fare riferimento ai segreti di un altro repository.

Due pratiche chiudono le lacune rimaste:

1. Tieni le credenziali di produzione fuori dai file del repository. Un `.env` inserito nell'immagine, o una credenziale scritta in un volume durante `up()`, viene copiato in ogni fork. Sposta quelle esistenti nei segreti per repository.
2. Limita la rete in uscita di un fork dove l'applicazione lo consente. Un nuovo fork riceve la policy `registry`, e `rdc repo policy set <fork> --egress` la restringe a `none` o la amplia a un elenco di host ([Egress dei fork](/it/docs/repositories-limits#fork-egress)).

## Correlati

- [Sicurezza degli AI Agent](/it/docs/ai-agents-safety)
- [Registro di audit](/it/docs/ai-agents-safety-audit)
- [Archivio di configurazione cifrato](/it/docs/config-storage)
