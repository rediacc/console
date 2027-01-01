---
title: "Macchine e cluster"
description: "Quante macchine copre una licenza, perché una macchina nuova è gratuita per i primi 7 giorni, cosa succede oltre il limite e come si contano i cluster."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: it
sourceHash: "fe45ab4fe73577b3"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Macchine e cluster

Una licenza copre fino a 5 macchine che eseguono le app del cliente, tutte nello stesso momento. Una macchina nuova è gratuita per i primi 7 giorni, quindi un test breve, uno spostamento o una sostituzione su un'altra macchina non richiede una licenza in più. Il numero di licenze per piano è nella [pagina dei prezzi](/it/pricing).

## Come si conta una macchina

- Una macchina conta dall'ottavo giorno dopo la sua prima licenza di app, finché un'app su di essa ha una licenza la cui data di rinnovo non è passata.
- Si possono avere contemporaneamente tante macchine nuove quante ne copre il piano, e mai più di 100 salvo diversa indicazione nell'ordine. Il nuovo lavoro su una macchina in più viene rifiutato e non viene creato nulla. Il ripristino dei dati del cliente lì funziona comunque; con un `rdc` vecchio, va prima aggiornato.
- Una macchina si riconosce dall'identità del suo hardware e del suo sistema. Una macchina spostata su nuovo hardware resta la stessa se la sua licenza viene aggiornata entro 40 giorni dall'emissione, o entro 72 ore su un piano gratuito per il quale non si è mai pagato. Un sistema reinstallato è una macchina nuova.
- Una macchina che conserva solo una copia inviata e mai avviata non conta.

| Piano | Macchine coperte | Macchine nuove alla volta |
|---|---|---|
| Account gratuito | 2 | 2 |
| Professional, gratuito per chi ha i requisiti | 3 (1 fino al completamento dell'approvazione) | 3 (1) |
| Professional | 5 per licenza | lo stesso numero |
| Business | 5 per licenza | lo stesso numero, al massimo 100 |
| Enterprise | 5 per licenza, o il numero dell'ordine | 100, o il numero dell'ordine |

## Rimuovere una macchina

Quando si rimuove una macchina che non si usa più, il suo posto si libera subito. Tutto ciò che vi si trova continua a funzionare: app, rinnovi delle licenze, backup e ripristino dei dati del cliente. Solo il nuovo lavoro lì attende per 7 giorni. Se la macchina è ancora in uso dopo 7 giorni, torna da sola e conta di nuovo. Una macchina spenta resta rimossa. Un proprietario o un amministratore può rimuovere qualsiasi macchina e annullare la rimozione entro 24 ore. Nei primi 7 giorni può rimuovere una macchina anche chi l'ha aggiunta, e annullare la rimozione allo stesso modo.

## Oltre il limite

Con più macchine di quante ne copre il piano, nulla di ciò che gira si ferma e non ci sono costi aggiuntivi.

| Quando | Cosa attende | Cosa continua |
|---|---|---|
| Dal giorno in cui una macchina conta e il piano è pieno | Il nuovo lavoro sulle macchine in eccesso: creare, copiare, trasferirvi un'app, ripristinare per prova | App in esecuzione, riavvii, rinnovi, backup |
| Dopo 30 giorni | Lo stesso lavoro su tutte le macchine | Lo stesso, e lo spostamento di un'app su una macchina coperta |
| Ripristinare i dati del cliente | Non attende mai. Con un `rdc` vecchio, va prima aggiornato | Funziona su ogni macchina, anche su una rimossa |
| Di nuovo entro il piano, dopo aver rimosso una macchina o aggiunto una licenza | Niente | Tutto, subito |

Le macchine in eccesso sono le ultime aggiunte, salvo che un proprietario o un amministratore ne scelga altre. Il proprietario riceve un'email il giorno 5 di una macchina nuova che sarà in eccesso, il giorno del superamento e dopo 7 e 23 giorni. Le ultime tre indicano le macchine in eccesso e il giorno dal quale il nuovo lavoro attende su tutte le macchine. Il periodo parte dall'email sul superamento del piano. Se il conteggio sembra sbagliato, si può rispondere all'email o scrivere al [supporto](/it/contact): una persona lo controlla. Fino alla risposta nessun lavoro attende a causa del conteggio, e i 30 giorni si fermano.

## Emissioni mensili di licenze di repository

La pagina di utilizzo del portale e `rdc plan status -m <machine>` mostrano il conteggio del mese di calendario corrente (UTC). Un'app conta una volta per macchina e mese. Un'altra licenza per la stessa app su quella macchina, per esempio con `rdc plan refresh`, non conta. Non contano nemmeno i rinnovi della macchina stessa e i tentativi falliti.

## Cluster

Il clustering fa parte di un accordo Enterprise, con un partner locale certificato o direttamente con Rediacc. Non è un'opzione self-service.

1. **Un nodo è una macchina.** Il cluster in sé non si conta, ma conta ogni nodo che esegue app.
2. **Costruirlo è gratis.** Creare il cluster, unire i nodi e avviare il piano di controllo non richiede licenze. Un nodo conta appena vi si colloca un'app, e i suoi primi 7 giorni sono gratuiti come per ogni macchina.
3. **Un fork di cluster su nodi esistenti** non aggiunge macchine. Ogni repository del cluster biforcato ottiene la propria licenza al primo utilizzo.
4. **Ridurre un cluster** o distruggerlo libera i posti dei suoi nodi.
5. **La crescita non ferma nulla.** Un cluster con più nodi di quanti ne copre il piano continua a funzionare. Il nuovo lavoro attende come descritto in [Oltre il limite](#over-the-limit).

Il numero di macchine per i cluster si concorda nell'ordine. Vedi [Contatti](/it/contact) per avviare quella conversazione.

## Correlati

- [Abbonamento e licenze](/it/docs/subscription-licensing)
- [Rinnovo della licenza sulle macchine](/it/docs/subscription-licensing-renewal)
