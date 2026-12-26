---
title: "Privilegi e capability"
description: "Cosa possono fare le funzioni del Rediaccfile, come un operatore concede di più e quali etichette di capability possono richiedere i container."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: it
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Privilegi e capability

`up()` e `down()` girano come utente universale (`rediacc`), non come root, dentro una sandbox che limita dove possono leggere e scrivere. L'ambiente è costruito per la funzione: le variabili elencate in [Servizi](/it/docs/services), i valori `REDIACC_SECRET_*` del repository e un `PATH` minimo. `sudo` non è disponibile in nessun caso. Una macchina il cui kernel non offre la sandbox rifiuta `up()` e `down()` invece di eseguirle senza confinamento.

## Cosa fallisce e come correggerlo

Quando una riga richiede più del livello predefinito, fallisce con l'errore della sandbox. Il journal e la CLI stampano la riga corrispondente del Rediaccfile insieme al comando di concessione.

| Un Rediaccfile fa | Vede | Soluzione |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Elimina `sudo`. Il passaggio o non richiede root o richiede una concessione |
| `chown` o `rm -rf` di una directory posseduta da un container | `Operation not permitted` | Esegui il passaggio in un container usa e getta come root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Scrive `.env` o altri file nel mount | Funziona, i file appartengono all'utente universale | Nessuna |
| Legge un percorso di sistema protetto o un dispositivo a blocchi | `Permission denied` | Chiedi a un operatore una concessione di percorso |
| Legge direttamente un segreto di tipo file | `Permission denied` | Usa `secrets:` di compose o un segreto in modalità env |
| `nvidia-smi` senza concessione del dispositivo | Il dispositivo manca | Concedi il dispositivo, vedi [GPU](/it/docs/gpu) |
| `sysctl -w` | `Permission denied` | Impostalo una volta sulla macchina come amministratore |

## Concedere più accesso

Solo un operatore concede l'accesso, dall'esterno del repository:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` aggiunge un percorso, in sola lettura a meno che non si indichi `:rw`. La macchina rifiuta un percorso che raggiunge un altro repository, il datastore o la configurazione propria di Rediacc.
- `--root` esegue le funzioni come root senza abbassamento dei privilegi. Un backup a freddo rifiuta un repository di questo tipo.
- Un agente non può dare `--root` a meno che l'operatore non abbia impostato `REDIACC_ALLOW_GRAND_REPO` prima dell'avvio dell'agente.
- Un fork parte senza alcuna concessione.

## Dichiarare cosa serve a un Rediaccfile

Una riga di commento dichiara un requisito. È solo una richiesta e non concede nulla:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` confronta la dichiarazione con le concessioni. Quando ne manca una, `up()` viene rifiutata prima che qualsiasi riga venga eseguita e il messaggio stampa il comando di concessione esatto. `down()` non lo controlla mai, quindi un commento modificato non può bloccare un `repo down` dell'operatore. `machine converge` salta un repository di questo tipo come `needs_lifecycle_grant`.

## Etichette di capability

Ogni container parte con un insieme minimo di capability Linux. Un servizio ne chiede di più con un'etichetta compose:

| Etichetta | Concede | Da usare per |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Checkpoint e ripristino CRIU. `--checkpoint` non è accettato in questa versione. Vedi [Regole della migrazione live](/it/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` e `/dev/net/tun` | Un client WireGuard dentro il container |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Ogni servizio usa la rete host, quindi confina un tunnel WireGuard in un namespace di rete interno al container per evitare che modifichi l'instradamento dell'host. Opzioni come `privileged: true`, `pid: host` e `ipc: host` vengono rifiutate qualunque siano le etichette, e il daemon Docker del repository risponde con `403`.

## Correlati

- [Servizi](/it/docs/services)
- [GPU](/it/docs/gpu)
- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
