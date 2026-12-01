---
title: Operazioni agentiche
description: Rilevamenti, il babysitter del team, chat automatiche, la finestra senza supervisione e la chiave macchina con i loro rischi, etichette di stack e Condividi feedback nel portale web di Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: it
sourceHash: "17d41d0fb69cd96a"
sourceCommit: "22965a8093b04bca39db5ec0fa47924c44ed51c9"
---

# Operazioni agentiche

Le operazioni agentiche trasformano i problemi sulle macchine di un team in lavoro che il team può vedere e gestire: un servizio fermo, un container in crash loop, un backup fallito, un componente esposto o un agente guasto aprono ciascuno una chat condivisa. I controlli che li individuano sono deterministici e non chiamano alcun modello. Un modello parte solo dopo il clic di una persona.

## Rilevamenti

Ogni problema è un rilevamento con una fonte, un codice, una gravità e un soggetto. Le fonti sono advisory, health, backup, forensics e feedback. La gravità è info, warning, error o critical.

Ogni codice corrisponde a una classe di correzione che decide quanta autonomia ha l'agente:

- **Auto-safe.** Riparazioni a basso rischio, come riavviare un container o eliminare immagini inutilizzate. Possono girare con un membro del team presente e all'interno di una finestra senza supervisione.
- **Auto-with-backup.** Gira solo dopo uno snapshot riuscito e solo dopo che una persona ha risposto alla scheda domanda.
- **Operator-only.** La chat stampa il comando esatto e non lo esegue mai.

Ogni strategia di correzione di un avviso di sicurezza sta fuori dalle classi automatiche e viene sempre chiesta. Vedi [Avvisi di sicurezza](/it/docs/security-advisories).

Il server conserva codici, gravità, stati e soggetti sottoposti a hash, così conteggi ed elenchi di chat sopravvivono a un ricaricamento, al dispositivo di un altro membro e a uno sblocco scaduto. Nomi di repository e container, righe di log e ogni altro dettaglio restano nel corpo cifrato della chat e sono leggibili solo dopo lo sblocco della configurazione.

Un rilevamento è open, fixing, fixed, snoozed o dismissed. Un rilevamento che rientra aggiorna la sua chat a risolto e la conserva.

I fallimenti dei backup arrivano come codice di motivo da un elenco fisso, per esempio archivio non raggiungibile, autenticazione fallita, quota superata, snapshot fallito o timeout. Il dettaglio in testo libero viene cifrato sulla macchina con la chiave pubblica della configurazione e non la lascia mai in chiaro.

## Il babysitter del team

Un amministratore del team imposta l'intervallo di controllo nelle impostazioni del team: disattivato, ogni 15 minuti, 30 minuti, 1 ora o 4 ore. Il valore predefinito è disattivato.

I controlli girano nel browser di un membro del team che ha la console aperta e sbloccata. Senza un membro così, non gira nulla. Con un intervallo di 1 ora, un container fermo alle 09:10 apre una chat entro le 10:10.

Ogni team ha una concessione di controllo. Una sessione sbloccata la richiede, la rinnova ogni minuto e la rilascia al blocco o alla chiusura. La sessione di un secondo membro vede la concessione e resta inattiva, così un controllo non gira mai due volte. Se chi la detiene chiude la scheda, la concessione scade e subentra un'altra sessione sbloccata.

Un'esecuzione legge lo stato di salute delle macchine, quello dei repository, l'analisi forense dei container che falliscono e lo stato dei backup del team, associa ogni risultato a un rilevamento e invia al server solo codici, gravità e soggetti sottoposti a hash.

## Chat automatiche

Ogni rilevamento aperto, nuovo o modificato, apre o aggiorna esattamente una chat automatica. La chat inizia con un testo deterministico costruito dal rilevamento, per esempio il container, il suo repository, il codice di uscita e le ultime righe di log.

Le chat automatiche sono condivise con tutto il team ed elencate nella sezione **Automatiche** della cronologia chat, sopra Fissate, con gravità e stato di ciascuna. Qualsiasi membro può aprirne una e scriverle.

Una risposta è il clic di consenso che avvia il modello sul provider IA di quel membro. Una correzione auto-safe appare come azione a un clic. Ogni altra correzione passa dalla scheda domanda, e a una scheda destinata all'approvatore risponde un amministratore del team. Vedi [Approvazioni](/it/docs/security-advisories#approvals).

Una presa in carico segna il membro che lavora su un rilevamento, così un secondo membro vede chi se ne occupa e si unisce alla stessa chat invece di avviarne un'altra.

## La finestra senza supervisione

Per impostazione predefinita non succede nulla finché nessuno è presente. Un amministratore del team può consentire all'agente di continuare a lavorare per una finestra fissa.

Allo sblocco l'amministratore spunta **Lascia lavorare l'agente in assenza di tutti** e sceglie 8, 12 o 24 ore. La casella di pericolo va spuntata per prima. La casella parte deselezionata, e l'accettazione viene registrata con la versione del testo, l'ora, l'utente e l'organizzazione. Una nuova versione del testo lo richiede di nuovo prima dell'uso successivo.

Durante la finestra:

- L'esecutore tiene la chiave di configurazione solo in memoria, mai su disco, fino alla fine della finestra.
- Esegue i controlli all'intervallo del team e applica solo correzioni auto-safe.
- Ogni altra correzione, ogni strategia di avviso e ogni scelta che potrebbe perdere dati attende come scheda domanda nella chat automatica, e gli amministratori del team ricevono un avviso e un'allerta.
- L'esecutore invia un heartbeat ogni 2 minuti. Una finestra senza heartbeat per 10 minuti viene segnata come interrotta, si apre un rilevamento agent-stopped e vengono avvisati l'amministratore che l'ha aperta e gli amministratori del team.

Alla fine della finestra l'esecutore non avvia nuovo lavoro e chiede all'amministratore che l'ha aperta: continuare finché l'attività corrente termina, oppure rimuovere subito il container. Continuare lascia concludere l'attività in corso per al massimo 2 ore e poi rimuove il container. In entrambi i casi la chiave viene eliminata e la cronologia chat dell'agente resta.

### Rischi

Mentre nessuno controlla, l'agente può fermare un servizio, cancellare dati toccati da una correzione o applicare una modifica sbagliata. Rediacc usa l'IA, e l'IA può sbagliare. I Termini di Rediacc si applicano a tutto ciò che l'agente fa in una finestra.

La modalità resta disattivata per ogni installazione finché il testo di consenso in vigore non è segnato come rivisto da Rediacc. Fino ad allora l'opzione è disabilitata con questo motivo.

I passaggi che fanno perdere dati non sono mai coperti da una finestra, da un'autorizzazione o da una concessione. Ognuno pone la propria domanda quando viene eseguito.

## La chiave macchina permanente

Un proprietario dell'organizzazione può invece scegliere una chiave tenuta dalla macchina, che sblocca una copia della chiave dell'organizzazione per controlli senza supervisione e senza finestra. Ha lo stesso limite auto-safe e lo stesso controllo di revisione.

Il suo testo di pericolo è più severo: la chiave sulla macchina può leggere ogni configurazione dell'organizzazione finché non viene revocata. L'accettazione è registrata a parte, la chiave è elencata con un pulsante Revoca, e una chiave rubata è una violazione di cui il proprietario viene informato tramite l'avviso di violazione esistente. Va attivata solo su una macchina fidata fisicamente e amministrativamente.

## Etichette di stack

Le etichette di stack nominano i componenti che un repository esegue, per esempio nginx, postgres o php. Indicano a Rediacc quali avvisi di sicurezza riguardano il repository, così una correzione urgente raggiunge prima il team giusto e l'agente parte dal componente giusto. Sono conservate non cifrate.

Le etichette provengono da un elenco fisso di componenti usato dagli avvisi. Due modi per impostarle:

- **Proporre etichette.** Un clic su un repository avvia una breve conversazione con l'agente, che legge file compose, immagini, processi in esecuzione e gestori di pacchetti. Un documento che si limita a citare una tecnologia non è una prova: un'etichetta richiede un processo in esecuzione, un livello di immagine o un pacchetto installato. Ogni etichetta proposta porta una riga di evidenza.
- **Scegliere a mano.** Qualsiasi componente dell'elenco può essere aggiunto o rimosso senza l'agente.

La proposta viene mostrata prima di salvare qualsiasi cosa. Ogni etichetta viene approvata, modificata o rifiutata.

## Condividi feedback

**Condividi feedback** si trova nel menu più del compositore, con una propria icona. Quando un esecutore va in crash, un turno fallisce o si verifica un errore di pagina, la chat mostra una piccola scheda che chiede se condividere un feedback. Nessuna chiamata al modello avviene finché non si fa clic sulla scheda.

L'agente intervista l'utente con schede domanda: cosa ci si aspettava, cosa è andato storto e come potrebbe migliorare. Poi redige un rapporto con i dettagli sensibili rimossi. La bozza si può modificare, e nulla viene inviato a Rediacc finché non è approvata. Una conversazione che conteneva un vero guasto produce sempre una bozza che nomina il guasto.

## La nota sull'IA

Una riga sotto la barra della chat riporta «Rediacc usa l'IA e può commettere errori.» e rimanda a questa pagina.
