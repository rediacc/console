---
title: "rdc repo diff"
description: "Mostra un diff a livello di file in stile Git tra due repository clonati copy-on-write, senza montare né percorrere a mano entrambi gli alberi."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: it
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff` elenca i file cambiati tra due repository correlati: un fork e il suo genitore, oppure due repository qualsiasi che condividono un antenato copy-on-write. Il comando è di sola lettura. Gira sulla macchina e il suo costo segue il numero di blocchi modificati e non la dimensione del repository, quindi un repository da 1 GB e uno da 100 GB con le stesse modifiche richiedono lo stesso tempo.

## Quando usarlo

- Vedere quali file ha toccato un agente AI in un fork della produzione prima di riportare indietro la modifica.
- Dopo un ripristino, confermare che sia tornato l'insieme di file atteso e che nient'altro sia cambiato.
- Ispezionare la divergenza accumulata da un fork di lunga durata.

Entrambi i lati devono condividere un antenato copy-on-write, quindi repository non correlati non si possono confrontare.

## Eseguire un diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Il ref posizionale è la destinazione (lato nuovo). `--base` è il lato vecchio e per impostazione predefinita è il genitore registrato nella configurazione locale.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` indica aggiunto, `M` modificato, `D` eliminato e `R` rinominato.

## Opzioni

| Opzione | Descrizione |
|---|---|
| `--base <ref>` | Repository con cui confrontare |
| `--name-only` | Un percorso per riga, senza lettera di stato |
| `--stat` | Variazione di byte e blocchi per file, con un totale |
| `--content [path]` | Diff unificato di un file di testo. Un file binario riporta `Binary files differ` |
| `--fast` | Salta la conferma del contenuto. Più veloce, ma un file può essere segnalato per eccesso come modificato |
| `-o json` | Output strutturato per script e agenti |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Output JSON

Il risultato sta in `data` dell'envelope standard ([riferimento dell'output JSON](/it/docs/ai-agents-json-output)): i conteggi `added`, `modified`, `deleted` e `renamed`, `total_bytes_changed` e un array `entries`. L'avanzamento va su stderr, così stdout resta pulito per `jq`.

| Campo della voce | Descrizione |
|---|---|
| `status` | `A`, `M`, `D` o `R` |
| `path`, `old_path` | Percorso sul lato di destinazione. `old_path` compare nei rinomini |
| `type` | `file`, `dir`, `symlink` o `other` |
| `old_size`, `size` | Dimensione in byte su ciascun lato |
| `bytes_changed`, `blocks_changed` | Quantità di dati modificati, arrotondata a blocchi interi |
| `content_changed` | Indica se è cambiato il contenuto e non solo i metadati |
| `mode_changed`, `uid_changed`, `gid_changed` | Modifiche dei metadati, con il vecchio e il nuovo valore accanto quando vero |
| `old_target`, `new_target` | Destinazioni dei symlink, per i symlink modificati |

## Limitazioni

- Un rinomino viene rilevato solo quando lo stesso file mantiene la propria identità. Eliminare e ricreare compare come un'eliminazione più un'aggiunta.
- `--content` gestisce solo file di testo.
- Un filesystem molto frammentato allunga l'esecuzione anche quando sono cambiati pochi byte.

## Correlati

- [Branching in stile Git](/it/docs/repo-branching)
- [Repository](/it/docs/repositories)
- [Git diff per immagini disco cifrate](/it/blog/git-diff-for-encrypted-disk-images)
