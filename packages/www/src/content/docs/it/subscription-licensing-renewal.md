---
title: "Rinnovo della licenza sulle macchine"
description: "Come le macchine rinnovano da sole le proprie licenze per i backup senza presidio, e come leggere un backup bloccato."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: it
sourceHash: "eae778938efb6be3"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Rinnovo della licenza sulle macchine

Un backup pianificato gira senza presidio e richiede una licenza non scaduta. La licenza di un fork dura al massimo 7 giorni, e le macchine non possiedono credenziali dell'account. L'auto-rinnovo colma questa lacuna: una macchina rinnova a partire dalla propria licenza installata, senza token e senza accesso.

## Come funziona il rinnovo

Ogni licenza registra l'indirizzo del server account che l'ha firmata. La macchina presenta la propria licenza installata a quel server, che verifica la propria firma e restituisce una licenza nuova con una nuova validità. La macchina la installa e la convalida di nuovo. Una macchina servita da due server account rinnova presso ciascuno. Il rinnovo riassocia inoltre la licenza alla macchina dopo la migrazione di una VM.

Ogni backup pianificato prova prima un rinnovo. Il tentativo è al meglio, quindi un rifiuto, un problema di rete o un agente Rediacc più vecchio non impedisce mai il backup stesso. Le licenze si possono anche aggiornare a mano dalla workstation:

```bash
rdc plan refresh -m <machine>
```

Con l'accesso effettuato, il comando recupera di nuovo dall'account le licenze della macchina. Senza accesso, la macchina rinnova da sé le proprie licenze che sono da rinnovare, come prima di un backup.

Un repository con licenza scaduta non blocca gli altri sulla stessa macchina.

## Perché un rinnovo viene rifiutato

| Causa | Soluzione |
|---|---|
| L'abbonamento è scaduto, sospeso o oltre il periodo di tolleranza | Fatturazione. Il rinnovo riprende quando l'abbonamento è attivo |
| Il certificato di delega è scaduto o revocato | Rinnova il certificato sul server on-premise |
| La macchina non corrisponde più e i 40 giorni di tolleranza sono trascorsi | Riemetti dalla macchina attuale |

Un rinnovo non viene mai rifiutato per il numero di macchine, né perché una macchina è stata rimossa.

Un rinnovo rifiutato lascia intatta la licenza installata, e la macchina continua a funzionare con essa finché non scade definitivamente.

## Leggere un backup bloccato

Quando la licenza rifiuta un backup, la macchina lo registra. Controlla con:

```bash
rdc machine status <machine> --licenses
```

La colonna `backups` riporta `BLOCKED` con il motivo, e lo stesso testo viene stampato sotto la tabella come errore. La colonna `renewed` mostra l'esito dell'ultimo rinnovo senza presidio, compreso il codice di rifiuto del server, che distingue un problema di fatturazione da uno del certificato. Un rinnovo riuscito, o un backup che supera il controllo, cancella il marcatore. Non serve confermare nulla.

## Correlati

- [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations)
- [Macchine e cluster](/it/docs/subscription-licensing-slots)
- [Catena di licenze e delega](/it/docs/license-chain)
