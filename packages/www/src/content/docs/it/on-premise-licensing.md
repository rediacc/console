---
title: "Licenze on-premise"
description: "Come un server on-premise riceve la licenza con un certificato di delega, e come applicarlo, rinnovarlo e risolvere i problemi."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: it
sourceHash: "96f35a9e6d25421a"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Licenze on-premise

Un server on-premise emette licenze in locale sotto un certificato di delega firmato a monte. Il certificato autorizza la chiave di firma del server e lo mantiene entro i limiti del piano dell'abbonamento. Il progetto crittografico è in [Catena di licenze e delega](/it/docs/license-chain). Questa pagina tratta le operazioni.

## Un abbonamento, un'installazione

Un abbonamento ha al massimo un certificato di delega attivo. Ogni installazione applica i propri limiti rispetto al proprio registro locale, quindi un secondo certificato moltiplicherebbe la quota senza modo di riconciliarla. Ambienti separati come staging, disaster recovery o un'altra regione richiedono un abbonamento ciascuno. La creazione di un secondo certificato attivo viene rifiutata, indicando il certificato esistente e la scelta tra rinnovare (che preserva la catena) oppure revocare e ricreare (che la azzera).

## Come arriva il certificato

L'installazione genera le chiavi di firma sulla macchina, e l'account con cui si è effettuato l'accesso emette un certificato per quella chiave esatta. L'installazione richiede un accesso in grado di emettere certificati di delega. A un accesso più vecchio o a un membro senza quell'ambito viene indicato di eseguire di nuovo `rdc auth login` come proprietario o admin con la 2FA. Si possono creare certificati anche nel portale, in **Delegation certs**. Per le macchine senza una via verso il server account, vedi [On-premise offline e CLI](/it/docs/on-premise-offline).

## Sostituire o rinnovare un certificato

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Il comando consegna il certificato al server in esecuzione, che lo verifica e risponde. Un server con HTTPS in uscita verso il server account rinnova automaticamente all'avvicinarsi della scadenza, con un token valido solo per il rinnovo creato durante l'installazione. Un rinnovo fallito mantiene il certificato attuale fino alla scadenza e ritenta più tardi.

## Quando un certificato viene rifiutato

Un certificato che il server rifiuta all'avvio non lo ferma. Il server parte con il livello gratuito, la firma delle licenze non è disponibile e `rdc server status` mostra `cert REFUSED (reason)`. Esegui `rdc server cert apply` con un certificato valido per ripararlo. Un certificato scaduto fa passare il server al livello gratuito nello stesso modo, e i servizi in esecuzione continuano a funzionare.

| Motivo | Causa |
|---|---|
| `malformed` | Il file non è un certificato valido |
| `bad-signature` | Non firmato dalla chiave upstream configurata |
| `wrong-key` | Emesso per una chiave diversa da quella di questo server |
| `expired` | Già oltre la propria validità |
| `not-newer` | Non più recente del certificato in vigore |
| `other-subscription` | Appartiene a un altro abbonamento |
| `chain-ahead`, `chain-fork` | Non corrisponde al registro di emissione locale del server |
| `no-upstream-key` | Il server non ha una chiave upstream con cui verificare |

## Proprietà di sicurezza

Il modello di delega difende da licenze falsificate (il server firma solo entro i limiti del piano), dalla condivisione di un certificato tra distribuzioni (la divergenza della catena viene rilevata al rinnovo), dall'elusione della quota con più installazioni (un certificato per abbonamento) e dal rollback della catena. Il token di rinnovo concede solo il rinnovo.

Non difende da una chiave privata on-premise trapelata, che può firmare licenze fino alla scadenza del certificato. Revoca il certificato, emettine uno nuovo per una nuova chiave e tratta come sospette le licenze firmate dalla vecchia chiave. La chiave master upstream è la radice di fiducia.

## Correlati

- [Installazione on-premise](/it/docs/on-premise)
- [On-premise offline e CLI](/it/docs/on-premise-offline)
- [Catena di licenze e delega](/it/docs/license-chain)
- [Abbonamento e licenze](/it/docs/subscription-licensing)
