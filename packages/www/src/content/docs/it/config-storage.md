---
title: Archivio di configurazione
description: Sincronizzazione cifrata delle configurazioni della CLI tra dispositivi e membri del team, con chiavi di sblocco, approvazioni e configurazioni per team
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: it
sourceHash: "1ee5ff3f323743c4"
sourceCommit: "54c48390a714896a893c354c92b43da3be27837f"
---

# Archivio di configurazione

L'archivio di configurazione mantiene sincronizzate le configurazioni della CLI di un'organizzazione tra dispositivi e membri del team. Le configurazioni vengono cifrate sul dispositivo prima del caricamento, quindi il server conserva solo testo cifrato e non possiede mai una chiave che ne apra una. La pagina [Sicurezza](/it/docs/config-storage-security) indica da cosa protegge e da cosa no.

## Come funziona

- **Chiave dell'organizzazione.** Per impostazione predefinita, un'unica chiave cifra le configurazioni di ogni team. Ogni membro ne conserva una copia sigillata.
- **Modi per sbloccare.** Una chiave di sblocco, cioè una passkey che apre la cassaforte, oppure il codice di ripristino. Ciascuno dei due apre la configurazione.
- **Chiavi di approvazione.** Qualsiasi passkey. Firma i comandi pericolosi e non apre mai la configurazione.

Lo sblocco è per dispositivo. Dopo uno sblocco, il lavoro quotidiano con la CLI non richiede alcun tocco della passkey.

## Configurazione iniziale

Prerequisiti: autenticazione a due fattori sull'account, un provider di passkey con supporto PRF (o un telefono tramite QR) e Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+.

1. Apri **Cassaforte** nelle impostazioni del portale e fai clic su **Configura la cassaforte**.
2. Registra una chiave di sblocco e fai clic su **Crea archivio di configurazione**.
3. Salva il **kit di ripristino**. La configurazione non si completa senza di esso.
4. Aggiungi una seconda chiave di sblocco, così perdere un dispositivo non provoca un blocco.
5. Collega la CLI:

```bash
rdc vault enable
```

Il comando stampa un link e un codice di abbinamento. Apri il link in un browser connesso allo stesso account, conferma il codice e sblocca. Per i dettagli vedi [Registrazione e sincronizzazione](/it/docs/config-storage-sync).

## Chiavi di sblocco e chiavi di approvazione

Per impostazione predefinita una passkey svolge entrambi i compiti quando può sbloccare. Un membro o l'intera organizzazione può richiedere una chiave di approvazione separata. La compatibilità delle passkey e il kit di ripristino sono descritti in [Chiavi e ripristino](/it/docs/config-storage-keys).

## Approvazioni

Un comando pericoloso modifica o elimina dati su una macchina o su un repository.

- **Safe mode (predefinita).** Ogni comando pericoloso chiede un tocco della chiave di approvazione, valido una sola volta per quel comando.
- **Consenti a proprio rischio.** Disattivato per impostazione predefinita. Un proprietario o admin lo abilita per l'organizzazione, poi un membro lo attiva per un periodo da 15 minuti a 8 ore. Un banner resta visibile fino al termine.
- **Non coperti.** I repository grand e le eliminazioni di interi repository chiedono conferma anche mentre Consenti a proprio rischio è attivo, e Consenti a proprio rischio non copre i comandi che un'IA propone. L'IA ti chiede conferma prima di alcuni passaggi, e altri passaggi possono partire senza una domanda.

## Configurazioni per team

Un'impostazione dell'organizzazione decide quante configurazioni può avere un team. Un proprietario o admin la modifica dalla pagina Cassaforte dopo aver confermato la propria identità.

| Impostazione | Comportamento |
|---|---|
| **Una** (predefinita) | Ogni team ha una sola configurazione. |
| **Più di una** | Un team può averne più di una. |

- Le organizzazioni che avevano già più configurazioni per un team partono con **Più di una**. Tornare a **Una** viene rifiutato finché un team ne ha più di una.
- La prima configurazione di un team è la sua **predefinita**, e la console apre quella. Eliminando quella predefinita, viene promossa la più vecchia tra le configurazioni rimaste del team.
- Con **Una**, `rdc vault enable` su un team che ha già una configurazione propone di collegarsi a essa. Senza un terminale termina con un errore che indica l'id della configurazione. Riesegui con `--config-id <id>` per collegarti.

## Dare un nome alle configurazioni

Una configurazione può avere un nome, per esempio `prod-eu`. Il nome viene cifrato nel browser o nella CLI prima del caricamento, quindi il server conserva solo testo cifrato e non lo legge mai. I nomi sono unici all'interno di un team, vengono confrontati senza distinguere maiuscole e minuscole né spazi in eccesso, e hanno da 1 a 64 caratteri. Una configurazione senza nome mostra il suo id breve.

```bash
rdc vault enable --name prod-eu
```

- **Nome esistente.** La CLI si collega alla configurazione con quel nome nel team, senza chiedere conferma.
- **Nome nuovo.** La CLI crea una configurazione con quel nome.
- **Nome già in uso.** Il comando termina e indica l'id della configurazione esistente. Scegli un altro nome, oppure passa `--config-id <id>` per collegarti.
- **Predefinito.** Senza `--name` si usa il nome della configurazione locale.

Nel portale, **Assegna un nome** dà un nome a una configurazione che non ne ha, e una rinomina lo cambia. Un cambio di chiave cifra di nuovo ogni nome.

## Modifiche di altri membri

Quando un altro membro fa un push, il portale viene a sapere della nuova versione entro cinque minuti, o subito al ritorno del focus, e ogni lettore vede chi l'ha scritta.

- **Toast.** Un portale sbloccato carica da solo la versione più recente e mostra un toast come `v43 by <name>, 2 min ago: machines/x changed`, con i primi due percorsi modificati e il conteggio dei restanti.
- **Bloccato.** Un portale bloccato non carica nulla e mostra `Config changed (v43 by <name>). Unlock to load.`, una volta per versione.
- **Unione nell'editor.** L'editor di configurazione non sovrascrive mai le modifiche non salvate. Mostra un banner che segnala una versione più recente e unisce al salvataggio: le modifiche a campi diversi si combinano, mentre un campo modificato da entrambe le parti viene elencato, così ogni riga può tenere la propria modifica o prendere l'altra versione. Il salvataggio resta disattivato finché ogni riga non è scelta e il risultato non supera il controllo dello schema.
- **CLI.** `rdc vault status` mostra la versione in cache e quella del server, con chi l'ha scritta e quando. Offline stampa `serverVersion: unknown`. Un push che dopo tre tentativi è ancora in conflitto indica la versione del server e l'autore e rimanda a `rdc vault refresh`.

## Isolamento dei team

Il passaggio a una cassaforte per team non è disponibile in questa versione.

Un proprietario dell'organizzazione può assegnare a ogni team il proprio store di configurazioni e la propria chiave. Il proprietario conferma con una passkey e tiene aperta la pagina mentre il browser sposta ogni versione salvata delle configurazioni di ciascun team sotto la nuova chiave di quel team. Alla fine viene mostrato una sola volta un kit di ripristino che apre ogni nuovo store. Chi possedeva la chiave dell'organizzazione prima della modifica la conserva, quindi ciò che ha già acquisito resta leggibile; l'isolamento protegge ciò che viene scritto dopo.

## Non ancora disponibile

La scelta di una diversa configurazione predefinita dal portale non è ancora disponibile. Finché l'isolamento dei team non è attivato, le configurazioni di tutti i team condividono un'unica chiave dell'organizzazione, e la delimitazione per team è un controllo di accesso lato server e non un isolamento crittografico.

## Correlati

- [Chiavi e ripristino](/it/docs/config-storage-keys), passkey, kit di ripristino, membri e cambio della chiave
- [Registrazione e sincronizzazione](/it/docs/config-storage-sync), registrazione headless, letture offline, versioni
- [Sicurezza](/it/docs/config-storage-security), protezione, limiti e risoluzione dei problemi
- [Modello di sicurezza](/it/docs/security-model), chi può vedere cosa
- [Console web](/it/docs/web-console), sblocco nel browser
