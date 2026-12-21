---
title: "Catena di licenze e delega"
description: "Come Rediacc rende evidente ogni manomissione nell'emissione delle licenze, e come funziona la firma delegata per le distribuzioni on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: it
sourceHash: "d7b52786d30bb780"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Catena di licenze e delega

Ogni licenza emessa da un server account viene registrata in un registro append-only, e ogni voce è collegata crittograficamente a quella precedente. Manomissioni, ripetizioni e condivisione delle licenze diventano rilevabili sulla macchina stessa. Le distribuzioni on-premise estendono questo meccanismo con un certificato di delega, che permette a un server locale di firmare licenze entro i limiti di un abbonamento.

## Da cosa protegge la catena

- **Voci saltate o riordinate.** Il numero di sequenza è monotono per abbonamento.
- **Cronologia modificata.** Ogni voce è legata a tutte quelle precedenti, quindi cambiare una licenza passata invalida tutte le successive.
- **Rollback del server.** L'agente Rediacc su ogni server ricorda la sequenza più alta vista per ogni repository, quindi un server che torna indietro nel tempo viene rifiutato.

Una macchina rifiuta una licenza che non supera uno di questi controlli e ne riporta il motivo. Rivalidare la licenza già installata viene accettato, quindi ogni repository si avvia normalmente ogni volta.

## Cosa controlla una macchina

| Controllo | Se fallisce significa |
|---|---|
| La firma è valida | La licenza è stata falsificata o alterata |
| La sequenza non è inferiore all'ultima vista | Il server ha riportato indietro la catena |
| Una sequenza ripetuta porta lo stesso hash di catena | Una catena biforcata ha riusato un numero |
| L'hash di catena corrisponde al contenuto della licenza | Una voce della catena è stata modificata |

Solo le operazioni che convalidano al livello completo leggono o fanno avanzare lo stato registrato della catena. L'avvio di un repository non lo sposta mai. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations).

## Come una licenza viene emessa e rinnovata

La workstation richiede una licenza mentre è autenticata, e il server la firma con il numero di sequenza successivo. Il rinnovo parte dalla macchina, che non possiede credenziali dell'account: la licenza già installata è essa stessa la prova del diritto. Un rinnovo mantiene l'identità del repository e ottiene nuove finestre di validità. Su un piano a pagamento non fallisce mai per il superamento del limite di macchine, mentre una nuova emissione sì. Su un piano fornito senza costi, un rinnovo oltre il limite viene rifiutato, tranne nei 30 giorni successivi alla fine di un piano a pagamento. Vedi [Rinnovo della licenza sulle macchine](/it/docs/subscription-licensing-renewal).

Un rinnovo può essere rifiutato con uno di questi codici. Un rifiuto lascia intatta la licenza installata.

| Codice | Significato |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | La firma o l'hash di catena non corrisponde al registro del server |
| `INVALID_LICENSE_PAYLOAD` | La licenza è malformata |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Il certificato di delega allegato non ha superato i controlli, è scaduto o è stato revocato |
| `LICENSE_IDENTITY_MISMATCH` | La macchina non è quella con licenza e i 40 giorni di tolleranza sono trascorsi |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED`, `TRIAL_REQUIRED` | L'abbonamento richiede attenzione |
| `RENEWAL_OVER_MACHINE_LIMIT` | Su un piano fornito senza costi, il rinnovo supererebbe il limite di macchine e i 30 giorni successivi alla fine di un piano a pagamento sono trascorsi |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Il repository appartiene a un altro abbonamento |
| `LICENSE_RENEWAL_FAILED` | Qualsiasi altro errore |

## Delega per l'on-premise

Un server on-premise firma le licenze con la propria chiave, autorizzata da un certificato di delega del server account upstream. L'agente Rediacc verifica entrambi i livelli: il certificato rispetto a Rediacc, poi la licenza rispetto al certificato. Il server on-premise non può firmare oltre i limiti del proprio piano, non può superare le emissioni totali indicate nel certificato e non può continuare a firmare oltre la validità. Ogni abbonamento ha un certificato attivo, e i clienti lo gestiscono nel portale su **/account/delegation-certs**.

Validità, valori predefiniti dei piani, applicazione del certificato unico attivo e flusso di lavoro nel portale sono in [Certificati di delega](/it/docs/license-chain-delegation). Rinnovo offline, rilevamento dei fork e audit sono in [Rinnovo air-gapped e audit](/it/docs/license-chain-air-gapped).

## Correlati

- [Certificati di delega](/it/docs/license-chain-delegation)
- [Rinnovo air-gapped e audit](/it/docs/license-chain-air-gapped)
- [Installazione on-premise](/it/docs/on-premise)
- [Abbonamento e licenze](/it/docs/subscription-licensing)
- [Canali di rilascio](/it/docs/release-channels)
