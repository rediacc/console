---
title: "Merge e pulizia dei commit"
description: "Unisci un fork o un commit in un altro senza modificare un repository attivo, poi raccogli i commit irraggiungibili e controlla i riferimenti."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: it
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Merge e pulizia dei commit

`rdc repo merge` porta un commit o un fork di origine in un fork di lavoro di destinazione. Il risultato viene costruito in una copia e poi scambiato, quindi un merge interrotto lascia intatta la destinazione originale. `rdc repo gc` e `rdc repo admin fsck` mantengono in ordine l'archivio dei commit. Per il modello alla base di commit e branch, vedi [Branching in stile Git](/it/docs/repo-branching).

## Merge

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opzione | Descrizione |
|---|---|
| `--from <source>` | Commit o fork di origine. Obbligatorio |
| `--force` | Arresta prima una destinazione montata o in esecuzione, poi esegue il merge. Senza, una destinazione di questo tipo viene rifiutata |
| `--resolve <ours\|theirs>` | Merge a tre vie per singolo file. Un file modificato da entrambe le parti mantiene la versione della destinazione (`ours`) oppure prende quella dell'origine (`theirs`) |
| `--base <guid>` | Antenato comune per il merge a tre vie. Per impostazione predefinita è il genitore del commit di origine, oppure il commit attuale della destinazione |

Senza `--resolve`, il merge prende l'intera immagine di origine, quindi la destinazione diventa l'origine. Con `--resolve`, i file modificati da una sola parte vengono presi da quella parte, e quelli modificati da entrambe seguono il flag. Vengono riportati i percorsi in conflitto:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

La risoluzione opera su file interi. Non produce hunk a livello di riga né marcatori di conflitto.

## Raccogliere i commit irraggiungibili

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Un commit è raggiungibile quando la punta di un branch o `HEAD` conduce a esso attraverso la catena dei genitori. `gc` elenca i commit presenti sulla macchina che nessun riferimento raggiunge e li elimina solo con `--apply`. Un commit montato o un fork di lavoro non viene mai raccolto. Non vengono raccolti nemmeno i dati che un promote ha sostituito: `gc` elenca a parte queste voci `pre-promote-`, e `rdc repo delete <name>:pre-promote-<date>` ne elimina una che non serve più. Scrivi sempre la parte dopo i due punti: senza di essa, il nome indica l'app stessa. Il comando viene allora rifiutato finché la configurazione contiene un fork dell'app, altrimenti elimina l'app.

## Controllare i riferimenti

```bash
rdc repo admin fsck -m server-1
```

`fsck` è di sola lettura. Riporta i riferimenti pendenti (un branch o `HEAD` che punta a un commit non presente sulla macchina) e i commit orfani (commit che nessun riferimento raggiunge). Per eliminare i commit orfani, guarda prima l'anteprima di `rdc repo gc -m server-1`, poi aggiungi `--apply`.

## Correlati

- [Branching in stile Git](/it/docs/repo-branching)
- [rdc repo diff](/it/docs/repo-diff)
