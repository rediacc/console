---
title: Recupero nel Tempo
description: "Recupera dati eliminati settimane fa dagli snapshot del repository, anche dopo che i backup normali li hanno già sovrascritti."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: it
sourceHash: "e627d20115d988d3"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **Quando gli altri perdono i dati per sempre, tu puoi viaggiare indietro nel tempo.**

**Nota:** Questo è un **esempio di caso d'uso** che mostra come Rediacc gestisce questo tipo di problema. Rediacc è una startup. Questi sono scenari realistici per cui il prodotto è stato costruito, non casi studio completati.

**Scenario di crisi:** Un nuovo assunto ha **eliminato accidentalmente** righe critiche dal tuo database di produzione 3 settimane fa. Il tuo sistema di backup conserva solo 2 settimane di storia. Con una configurazione normale, quei dati sono perduti.

## Il Problema

Mehmet gestisce il database di una grande piattaforma e-commerce. Una mattina i clienti iniziano a lamentarsi che alcuni record di ordini precedenti **non sono visibili**. Indaga. Un ingegnere appena assunto aveva **eliminato accidentalmente** righe critiche dal database di produzione 3 settimane fa, **connettendosi al database di produzione invece dell'ambiente di test**. L'errore classico che ogni DBA ha commesso almeno una volta o ha visto fare a un junior.

**Sistema di backup esistente:**
* I backup completi vengono eseguiti una volta alla settimana
* I **backup incrementali** vengono registrati giornalmente

**Il dilemma:** l'eliminazione è avvenuta **prima del backup più vecchio ancora conservato**, quindi i dati persi non si trovano in nessun file di backup. I backup giornalieri contengono **solo le modifiche delle ultime 2 settimane**, quindi **le righe eliminate non possono essere recuperate**.

## Impatto della Crisi

A causa dei dati persi:
* L'azienda **non può elaborare le richieste di rimborso** dei propri clienti
* Si verificano incoerenze nel sistema di pagamento
* Le lamentele si diffondono rapidamente sui social media

**Risultati:**
* Il team di assistenza clienti è sotto **forte pressione**
* La reputazione dell'organizzazione viene **rapidamente danneggiata**
* Il recupero manuale riporta **solo una parte dei dati**

**Ulteriore sfida:**
* Per ridurre i costi di archiviazione, l'organizzazione conserva **solo gli ultimi 2 settimane di backup**
* I dati eliminati non si trovano nei **backup recenti**

## Soluzione Rediacc

Ecco la configurazione a "macchina del tempo" che Mehmet costruisce con Rediacc:

![Recupero nel Tempo](/img/time-travel-recovery.svg)

### 1. **Snapshot**
* Una strategia di backup acquisisce ogni ora uno snapshot del repository, e una policy di retention conserva gli snapshot per più di 3 settimane
* Questi snapshot coprono anche i momenti immediatamente prima dell'eliminazione dei dati

### 2. **Tornare Indietro nel Tempo**
* Mehmet sceglie un momento appena prima dell'eliminazione con `rdc backup restore --at`
* Lo snapshot di 3 settimane fa viene ripristinato con un nuovo nome, accanto al database in produzione. Il tempo necessario dipende dalle sue dimensioni

### 3. **Recupero Completo**
* La copia ripristinata contiene ancora le righe eliminate. Mehmet le ricopia nel database in produzione
* Un ripristino non riporta i segreti salvati in Rediacc. Mehmet reimposta quelli necessari alla copia con `rdc repo secret set`

## Risultato

* Le righe eliminate sono **di nuovo nel database in produzione**
* Il database in produzione **ha continuato a funzionare** durante il ripristino
* Ogni snapshot orario ha salvato **solo i dati modificati**
