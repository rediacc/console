---
title: "Segreti del repository"
description: "Inietta credenziali di deploy nei container senza scriverle nell'immagine del repository, e tienile fuori dai fork."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: it
sourceHash: "f0f7cffdf2673779"
sourceCommit: "8a6c49a43d4fee1fa44aa4e2ccea0ba31c3ca8c0"
---

# Segreti del repository

Un segreto per repository è una credenziale di deploy consegnata ai container senza essere scritta nell'immagine cifrata del repository. Vive separato dai dati del repository, quindi un fork non lo eredita mai. Un fork parte con una mappa dei segreti vuota e non può agire come identità di produzione verso servizi esterni.

Un segreto è in sola scrittura. `get` restituisce un digest SHA-256, mai il valore, sia a persone sia ad agenti. Un valore dimenticato si recupera da un password manager e si ruota.

Per un percorso guidato tra impostazione, deploy, verifica e rotazione, vedi il [tutorial sulla gestione dei segreti](/it/docs/tutorial-managing-secrets).

## Gestire i segreti

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Imposta** una nuova chiave con `--current ""`.
2. **Rimuovi** una chiave esistente con `--current -` e il suo valore attuale su stdin, come prova che lo conosci. Per **sovrascrivere** una chiave, prima rimuovila, poi imposta il nuovo valore.
3. **Ruota** senza conoscere il valore precedente passando invece `--rotate-secret`. Viene registrata nell'audit come rotazione. `--current` e `--rotate-secret` si escludono a vicenda.

`-` legge un valore da stdin, così non finisce nella cronologia della shell né nell'elenco dei processi. Ogni chiamata legge un solo valore, per questo una sovrascrittura richiede due comandi. Un segreto non sta mai sulla riga di comando. `DB_HOST` qui sopra è un indirizzo e non un segreto, quindi il suo valore può stare lì.

## Modalità di consegna

| Modalità | Consegna | Da usare per |
|---|---|---|
| `env` | Esportato come `REDIACC_SECRET_<KEY>`, richiamato in compose come `${REDIACC_SECRET_<KEY>}` | Stringhe di connessione che l'applicazione legge già dall'ambiente |
| `file` | Scritto in un file in memoria sull'host, montato tramite `secrets:` di compose, letto in `/run/secrets/<name>` | Qualsiasi dato sensibile. Il valore non compare in `docker inspect` né nell'ambiente del processo |

Un file compose che usa entrambe:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Il nome in minuscolo (`stripe_live_key`) è il nome del file dentro il container. La parte finale in maiuscolo del percorso sull'host corrisponde al `--key` indicato a `secret set`. `renet compose` compila `${REDIACC_NETWORK_ID}`.

## Regole di isolamento

- Un percorso di `secrets:`, `configs:` o `env_file:` di compose che punta alla directory dei segreti di un altro repository viene rifiutato, e `--unsafe` non lo scavalca.
- La sandbox del Rediaccfile può leggere solo i segreti del proprio repository.
- `rdc repo fork` non copia i segreti. Esegui `rdc repo secret set` sul fork per dargli i propri.

## Agenti

`repo secret list` e `repo secret get` sono disponibili agli agenti IA come strumenti MCP e restituiscono solo nomi e digest. `set` e `unset` restano nella CLI, dove gli agenti trovano lo stesso controllo `--current` delle persone. Quando il controllo rifiuta, l'errore JSON porta i comandi in `errors[].next.options[].run`, che un agente riporta alla lettera all'utente. Vedi [Sicurezza degli agenti IA](/it/docs/ai-agents-safety).

## Correlati

- [Repository](/it/docs/repositories)
- [Servizi](/it/docs/services)
- [Cheat sheet dei comandi](/it/docs/rdc-cheat-sheet#per-repo-secrets)
