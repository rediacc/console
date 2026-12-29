---
title: Console web
description: Esegui l'intera CLI rdc dal browser con moduli, selettori di risorse, approvazioni e cronologia delle esecuzioni
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: it
sourceHash: "e6ce3d4fb23bbd02"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Console web

La console web è un'interfaccia nel browser sopra la CLI `rdc`, su `/account/console`. Viene generata dal contratto della CLI, quindi ogni comando ha un modulo con convalida e selettori di risorse, e i nuovi comandi compaiono automaticamente. Ogni comando che può [essere eseguito tramite un proxy](/it/docs/proxy-and-executor#what-can-run-through-a-proxy) ha anche un pulsante Run.

La console è una funzionalità a pagamento, nascosta nel piano Gratuito, e vincolata al ruolo, così un admin dell'organizzazione controlla chi la vede.

## Sbloccare la configurazione

La console legge macchine, repository e altre risorse dall'[archivio di configurazione](/it/docs/config-storage) cifrato e le decifra nel browser.

- **Bloccata**, si possono sfogliare il catalogo dei comandi e ogni modulo.
- **Sbloccata**, i comandi vengono eseguiti e i selettori si riempiono dalla configurazione. Sblocca con una chiave di sblocco o con il codice di ripristino.

Uno sblocco serve ogni scheda aperta, e un ricaricamento resta sbloccato. Un segreto compare mascherato, e un solo valore alla volta viene mostrato per 2 minuti. La configurazione si blocca su richiesta, all'uscita dall'account o dopo il tempo di inattività scelto dal membro (da 5 minuti a 4 ore, 30 minuti per impostazione predefinita), entro il limite dell'organizzazione. Quando un team ha più configurazioni, la console apre quella predefinita del team. Vedi [Configurazioni per team](/it/docs/config-storage#configs-per-team).

## Eseguire un comando

1. Trova il comando nel catalogo o con la palette dei comandi (Cmd-K o Ctrl-K).
2. Compila il modulo. Ogni selettore elenca macchine, repository, datastore, storage, cluster, provider cloud e strategie di backup, e viene accettato anche un valore digitato a mano.
3. Fai clic su **Esegui**. Quando il comando chiede prima conferma, la domanda compare nella pagina sotto il modulo ([Approvazioni](#approvals)). Il comando e le chiavi delle parti della configurazione che il servizio apre per esso viaggiano cifrati verso il servizio di comandi, e l'output torna in streaming. Vedi [che cosa apre il servizio di comandi ospitato, e per quanto tempo](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copia in un terminale o in uno script la riga di comando CLI equivalente mostrata nel modulo.

Un'esecuzione è mostrata come una scheda, con i suoi passaggi e il risultato in **Esecuzione** e il testo stampato in **Output grezzo**. Un comando lungo continua in background, e si può lasciare la pagina. Se nel frattempo la configurazione si blocca, la scheda chiede lo sblocco e poi prosegue.

Un selettore filtra in modo dipendente: scegliere una macchina restringe a essa il selettore dei repository, e un costruttore di ref compone `name:tag@machine`. Alcuni selettori eseguono un comando in tempo reale, per esempio i container su una macchina.

Molti comandi che modificano la configurazione, come `config set` o `machine add`, vengono eseguiti anche sul servizio di comandi. Il servizio restituisce la modifica, e il browser la controlla e la salva. I comandi che non possono essere eseguiti lì, come `config edit`, vanno all'editor di configurazione della console, dove la modifica viene cifrata e inviata. Vedi [Proxy ed executor](/it/docs/proxy-and-executor) per sapere quali comandi girano da remoto.

## Digitare un comando

La casella di testo dell'assistente accetta anche comandi, nella sua pagina e nel pannello accanto a ogni altra pagina. Una riga che inizia con `rdc` viene eseguita direttamente, e nessun modello viene interpellato. Digitando `/` si apre un menu con i comandi e le ricette. Vedi [Comandi nella casella di testo](/it/docs/ai-console#commands-in-the-text-box).

## Ricette

Una ricetta guida in un'attività una domanda alla volta, per esempio un primo server, una copia di un'app o un backup con la sua prova. Le ricette si trovano sopra l'elenco di tutti i comandi, in **Per iniziare**, in una chat vuota e nel menu dietro `/`.

1. Scegli una ricetta. Una scheda dice che cosa fa, quali comandi esegue qui e che cosa resta dopo.
2. Rispondi a ogni domanda con **Sì** o **Non ora**. Viene chiesto solo ciò che manca su questo sistema, e ogni comando chiede le approvazioni che gli servono sempre.
3. Alla fine la ricetta propone di eliminare ciò che ha creato o di tenerlo.

Una ricetta continua quando si apre un'altra pagina. **Non ora** la termina e nomina ciò che è stato creato fin lì.

## Approvazioni

Un comando pericoloso modifica o elimina dati su una macchina o su un repository e richiede un'approvazione.

- **Safe mode (predefinita).** La console mostra il comando completo e chiede un tocco della chiave di approvazione, valido una sola volta per quel comando. Un comando che distrugge qualcosa chiede anche il nome del suo bersaglio, digitato a mano.
- **Consenti a proprio rischio.** Quando l'organizzazione lo abilita, un membro lo attiva per un periodo da 15 minuti a 8 ore. Un banner mostra l'ora di fine, e termina in anticipo quando la configurazione si blocca.
- **Non coperti.** I repository grand e le eliminazioni di interi repository chiedono conferma anche mentre Consenti a proprio rischio è attivo, e Consenti a proprio rischio non copre i comandi che un'IA propone. L'IA ti chiede conferma prima di alcuni passaggi, e altri passaggi possono partire senza una domanda.

Per impostazione predefinita la passkey di sblocco approva anche. Vedi [Chiavi di sblocco e chiavi di approvazione](/it/docs/config-storage#unlock-keys-and-approval-keys).

## Aggiungere una macchina

Il servizio di comando si connette solo alle macchine con un'identità host registrata. Per una macchina nuova, la console mostra l'impronta, e un admin la conferma una volta. Una chiave host cambiata viene rifiutata finché un admin non conferma la nuova.

## Navigare

- **Comandi**, nel menu, raccoglie le ricette, un riquadro per ogni tipo di risorsa e tutti i comandi.
- **Le pagine delle risorse** elencano macchine, repository e job, con i comandi collegati come azioni.
- **[Processi](/it/docs/portal-runs)** conserva i comandi degli ultimi 30 giorni, per rivedere un risultato ed eseguire di nuovo un comando.

## Correlati

- [Archivio di configurazione](/it/docs/config-storage)
- [Proxy ed executor](/it/docs/proxy-and-executor)
- [Modello di sicurezza](/it/docs/security-model)
