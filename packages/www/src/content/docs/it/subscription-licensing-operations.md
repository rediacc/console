---
title: "Cosa richiede ogni operazione"
description: "Quali operazioni sui repository richiedono una licenza valida, cosa continua a funzionare dopo la fine di un abbonamento e come si recuperano gli errori di licenza."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: it
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Cosa richiede ogni operazione

La licenza di un repository lega un repository a una macchina e a un abbonamento. Le operazioni vengono controllate a uno di quattro livelli, e il livello decide cosa fermano una licenza scaduta o un abbonamento terminato.

| Livello | Operazioni | Scadenza controllata |
|---|---|---|
| Provisioning | `repo create`, `repo fork`, `repo commit` | Sì, e prima viene emessa una licenza |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, backup pianificati | Sì |
| Operate | `repo up`, `repo up --all`, `repo exec`, avvio automatico al riavvio | No |
| None | `repo down`, `repo delete`, elenchi e comandi di sola lettura | Nessuna licenza richiesta |

Firme, associazione alla macchina e associazione al repository vengono applicate a ogni livello. Solo le finestre temporali sono allentate per operate, quindi una licenza scaduta non può mai impedire a un repository di funzionare o di fermarsi.

Una macchina oltre il limite del piano non accetta nuovo lavoro; ciò che è in esecuzione continua. Vedi [Macchine e cluster](/it/docs/subscription-licensing-slots).

## Dopo la fine di un abbonamento

Un repository in esecuzione continua a funzionare. Due regole valgono per tutto il resto:

- **Le operazioni che richiedono il server account** si fermano subito, perché il server rifiuta di firmare: `create`, `fork` e qualsiasi aggiornamento o rinnovo.
- **Le operazioni che richiedono solo una licenza valida installata** proseguono finché non scade definitivamente: `resize`, `expand` e il trasferimento dei backup. La licenza di un repository scade definitivamente 60 giorni dopo la data di fine dell'abbonamento. La licenza di un fork dura al massimo 7 giorni, quindi le macchine con molti fork si affidano all'[auto-rinnovo](/it/docs/subscription-licensing-renewal).

Un abbonamento terminato ferma quindi subito la crescita della flotta, e dopo 60 giorni la crescita dei repository esistenti.

## Macchine offline

La convalida avviene sulla macchina, quindi i comandi in esecuzione non richiedono alcuna connessione al server account. La verifica della firma non può essere disattivata. Una licenza scaduta va sostituita prima di `resize` o `expand`, dalla workstation oppure con il rinnovo da parte della macchina stessa.

## Spostare una VM

L'ID di una macchina deriva da identificatori hardware e cambia quando un provider migra una VM. Una licenza è accettata per 40 giorni dal giorno in cui è stata emessa, anche quando l'ID della macchina non corrisponde più. Un aggiornamento entro questo periodo la associa al nuovo ID. Su un piano fornito senza costi a un'organizzazione che non ha mai pagato, questo margine è di 72 ore. Entro questo periodo ogni repository continua a funzionare senza alcun passaggio manuale, e dopo l'aggiornamento la macchina spostata conta come la stessa macchina nel [numero di macchine](/it/docs/subscription-licensing-slots). Controlla con `rdc machine status <machine> --system --licenses`.

## Recupero dagli errori

| Risultato | Comportamento |
|---|---|
| `missing` | `rdc` autorizza se serve, aggiorna le licenze e riprova una volta. Normale al primo utilizzo dentro un datastore appena clonato |
| `expired` | `rdc` aggiorna le licenze e riprova una volta |
| `machine_mismatch` | Fallisce; riemetti dalla macchina attuale |
| `repository_mismatch` | Fallisce; aggiorna le licenze esplicitamente con `rdc plan refresh` |
| `identity_mismatch` | Fallisce; il repository non corrisponde alla licenza installata, per esempio un file copiato da un altro datastore |
| `invalid_signature`, `sequence_regression` | Fallisce come problema di integrità |
| `cert_expired` | Ogni operazione dei livelli Provisioning e Full fallisce, mentre `repo up` e l'avvio automatico continuano a funzionare. Rinnova il certificato di delega |
| `cert_invalid` | Fallisce; riemetti il certificato dopo aver corretto il limite violato |

Un caso che fallisce non consuma chiamate di aggiornamento o emissione dell'account.

## Correlati

- [Abbonamento e licenze](/it/docs/subscription-licensing)
- [Catena di licenze e delega](/it/docs/license-chain)
- [Repository](/it/docs/repositories)
