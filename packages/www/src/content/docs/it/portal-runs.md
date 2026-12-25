---
title: Esecuzioni del portale
description: La pagina Esecuzioni, con tutti i comandi lanciati sulle macchine dell'organizzazione, i filtri a chip, la barra dei passaggi e il link ai dettagli di ogni esecuzione.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: it
sourceHash: "41c233d3f61b1471"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Esecuzioni del portale

Esecuzioni è la cronologia dei comandi, all'indirizzo **/account/console/runs**. Ogni comando lanciato dall'executor dell'organizzazione lascia una riga, quindi la pagina non richiede di indicare alcuna macchina. Un'esecuzione fallita e una conclusa subito compaiono nell'elenco come tutte le altre.

## Chip di filtro

Quattro chip restringono l'elenco. Ne è attivo sempre uno solo, e cambiarlo fa ripartire l'elenco dall'esecuzione più recente:

- Il primo chip mostra le esecuzioni avviate dall'utente connesso. È selezionato all'apertura.
- **Team** mostra le esecuzioni del team dell'utente.
- **In corso** mostra le esecuzioni ancora in volo.
- **Fallite** mostra le esecuzioni terminate con un errore.

La casella di testo sopra la tabella filtra le righe caricate per comando, macchina o repository.

## L'elenco delle esecuzioni

Le righe arrivano dalla più recente, a 25, 50 o 100 per pagina, e si scorrono con **Precedente** e **Avanti**. La pagina non mostra un totale, perché contare tutte le esecuzioni dell'organizzazione costerebbe più di quanto valga l'elenco. La pagina corrente viene riletta ogni pochi secondi, così una riga in corso tiene il passo dell'executor senza ricaricare.

Ogni riga mostra:

- **Comando**, il percorso del comando, per esempio un'esecuzione di `repo up`.
- **Macchina**, su cui è stato eseguito, vuota per un'esecuzione che non ne indicava nessuna.
- **Stato**, come badge: In corso, Scollegata, Riuscita, Avvisi, Fallita, Annullata o Persa. Persa significa che l'executor ha smesso di riferire sull'esecuzione, quindi l'esito è sconosciuto.
- **Avviato**, come tempo relativo.
- **Passaggi**, una barra impilata per un'esecuzione che ha riportato passaggi cronometrati. Aprendola, i passaggi sono elencati dal più lento.
- **Dettagli del job**, un link alla [pagina dedicata dell'esecuzione](/it/docs/portal-run-detail).

Quando nessuna esecuzione corrisponde a chip e testo, la tabella lo dice invece di mostrare righe. Le esecuzioni si conservano 30 giorni e poi vengono eliminate, quindi la cronologia più vecchia non compare.
