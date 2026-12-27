---
title: Sicurezza dell'archivio di configurazione
description: "Rediacc può leggere le password e le chiavi salvate? Cosa protegge l'archivio di configurazione, cosa non può proteggere e come risolvere gli errori comuni."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: it
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Sicurezza dell'archivio di configurazione

Rediacc non può leggere password, chiavi o altri valori di una configurazione archiviata, perché il suo server non ha nessuna chiave che ne apra una. Un comando o una chat che gira sul servizio di comandi ospitato è un'altra cosa: quel servizio apre le parti che gli servono nella sua memoria di lavoro per un tempo limitato ([che cosa apre, e per quanto tempo](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

L'archivio di configurazione è costruito in modo che la compromissione dei dati conservati sul server non esponga una configurazione. Un server che serve un'app web modificata è un caso diverso. Questa pagina dichiara cosa è protetto, cosa nessun progetto può impedire e come risolvere gli errori più comuni.

## Cosa è protetto

Le configurazioni memorizzate restano riservate anche in caso di compromissione del server: non conserva alcuna chiave dell'organizzazione, alcun segreto di sblocco e alcuna chiave privata. Ogni configurazione è legata al proprio store, team e versione, quindi il server non può scambiarne o alterarne una senza essere scoperto.

Per impostazione predefinita, ogni team è separato dagli altri da un **controllo di accesso lato server, non da un isolamento crittografico**: un'unica chiave dell'organizzazione cifra le configurazioni di ogni team, e il server stabilisce quali team un membro può leggere. Con l'[isolamento dei team](/it/docs/config-storage#team-isolation), ogni team ha la propria chiave; il passaggio di un'organizzazione a questo isolamento non è disponibile in questa versione.

## Cosa nessun progetto può impedire

Gli strumenti per sviluppatori sul browser sbloccato di una persona, uno script in esecuzione nella pagina mentre è sbloccata, un'app web malevola servita da un server non attendibile e le estensioni del browser con accesso alla pagina.

## Cosa può e non può fare il server

| Il server può | Il server non può |
|---|---|
| Vedere id delle configurazioni, team, numeri di versione, timestamp, dimensioni dei blob, numero e tipo dei campi e indirizzi IP dei client | Vedere nomi di macchine, repository o storage (sono oscurati) né alcun valore della configurazione |
| Vedere il numero di parti sigillate di una configurazione (ogni macchina, repository e fornitore di IA è una parte a sé, come anche le impostazioni e le chiavi), e vedere così che una parte è stata aggiunta o rimossa | Vedere il nome di una parte |
| Rifiutare, ritardare o eliminare le configurazioni e la loro cronologia | Servire il contenuto di una configurazione come se fosse di un'altra, o modificarlo, senza che il dispositivo se ne accorga |
| Servire una versione vecchia a un dispositivo che non ne ha mai vista una più recente | Servire alla CLI una versione più vecchia di una che ha già visto |
| Nasconderti una versione o conservare una copia di una che hai cancellato | Far passare una versione per un'altra |

## Nel browser

- La chiave dell'organizzazione resta all'interno di un worker in background del browser e non può essere esportata. Uno sblocco serve ogni scheda aperta.
- Un segreto compare mascherato, e un solo valore alla volta viene mostrato per 2 minuti.
- La configurazione si blocca su richiesta, all'uscita dall'account o dopo il tempo di inattività scelto dal membro (da 5 minuti a 4 ore, 30 minuti per impostazione predefinita), entro il limite dell'organizzazione. Un blocco termina anche le sessioni dei comandi e Consenti a proprio rischio.

## Altre protezioni

- **L'eliminazione richiede conoscenza.** Rimuovere un valore già confermato richiede di dimostrare che il valore era noto, quindi un agente con accesso parziale non può eliminare campi in silenzio.
- **Token a rotazione.** Ogni token di configurazione ruota a ogni richiesta, è legato all'indirizzo IP del primo utilizzo e scade dopo 7 giorni senza utilizzo.
- **Sigillato a riposo.** la cache locale e i file dei token contengono i segreti solo come testo cifrato con una chiave del portachiavi del sistema operativo, così un file di configurazione o un backup copiati non li espongono finché il sigillo è attivo (`rdc config seal off` e `REDIACC_SECRET_STORE=file` lo disattivano; vedi [Sincronizzazione dell'archivio di configurazione](/it/docs/config-storage-sync)).
- **Revoca.** Rimuovere un membro elimina subito le sue chiavi e i suoi token. Ciò che ha già scaricato resta sul suo dispositivo, e il successivo cambio di chiave impedisce alla sua vecchia chiave di aprire le versioni future.

## Risoluzione dei problemi

| Errore | Causa | Soluzione |
|---|---|---|
| PRF not supported | La passkey non può produrre un segreto PRF | Usala come chiave di approvazione e sblocca con un provider PRF o con un telefono tramite QR |
| X25519 not supported | Browser troppo vecchio | Aggiorna a Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+ |
| Already configured | Esiste già uno store per l'organizzazione | Gestiscilo su `/account/config-storage` |
| Token expired | Nessuna attività per 7 giorni, o un cambio di rete | Esegui `rdc auth login` o `rdc vault enable` |
| Config came back at an older version | Il server ha restituito una copia più vecchia di quella che il dispositivo aveva già visto | Riprova, e segnala il problema se persiste |
| Cannot remove last member | Bloccherebbe lo store in modo permanente | Aggiungi prima un altro membro |
| Approval refused | Il comando è cambiato dopo l'approvazione, oppure l'approvazione è stata già usata | Esegui di nuovo il comando e approvalo |

## Correlati

- [Archivio di configurazione](/it/docs/config-storage)
- [Modello di sicurezza](/it/docs/security-model)
- [Proxy ed executor](/it/docs/proxy-and-executor)
