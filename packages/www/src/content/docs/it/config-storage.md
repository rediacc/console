---
title: Archivio di Configurazione
description: Sincronizzazione cifrata lato client della configurazione con sblocco tramite passkey o kit di recupero
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: it
sourceHash: "585ac2591e438eac"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Archivio di Configurazione

L'archivio di configurazione sincronizza una configurazione CLI tra dispositivi. Le configurazioni sono cifrate sul dispositivo con una chiave di cifratura del contenuto (CEK) che il server non possiede mai. La sezione [Sicurezza](#security) indica esattamente da cosa questo protegge e da cosa no.

## Metodi di sblocco (slot delle chiavi)

C'è una sola CEK per archivio, avvolta indipendentemente per ciascun metodo di sblocco, in modo simile agli slot delle chiavi di LUKS. Ogni singolo slot apre la stessa chiave, e gli slot possono essere aggiunti o rimossi senza dover ricifrare i dati:

| Metodo | Cos'è | Note |
|--------|-----------|-------|
| **Passkey** | Passkey WebAuthn con estensione PRF, su questo dispositivo o su uno smartphone tramite codice QR | L'opzione più solida; basata su hardware |
| **Kit di recupero** | Un codice generato nel formato `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX`, salvato come kit stampato o scaricato | Obbligatorio per ogni membro; il codice viene mostrato solo mentre il kit viene salvato, quindi conserva il kit in un posto sicuro |

Un **segreto macchina** non è uno slot: serve a registrare una macchina headless (vedi [Iscrizione CLI headless](#headless-cli-enrollment)) e non conta come modo per sbloccare l'archivio per una persona.

Ogni metodo alimenta la stessa pipeline: lo slot produce un segreto che si combina con un segreto conservato dal server per sbloccare la CEK. Nessuna delle due metà da sola è sufficiente, e il segreto dello slot non raggiunge mai il server. Entrambi i segreti hanno entropia sufficiente, quindi il server, che conserva la chiave avvolta e la sua metà della chiave di avvolgimento, non ha nulla da indovinare offline.

Gli slot si gestiscono dal portale, nella pagina Archivio di Configurazione. Le organizzazioni che vogliono uno sblocco solo hardware possono attivare la policy **richiedi passkey**, che rifiuta e revoca gli slot non-passkey per l'intero archivio.

Lo sblocco è per dispositivo: sblocchi una volta su un nuovo dispositivo, dopodiché le operazioni CLI quotidiane (push/pull) funzionano senza toccare una passkey o digitare un codice di recupero.

## Prerequisiti

- **Autenticazione a due fattori** abilitata sull'account
- Per il metodo **passkey**: un provider di passkey con supporto PRF, ad esempio una chiave di sicurezza FIDO2 (come YubiKey), iCloud Keychain, Google Password Manager, 1Password o Dashlane, sul dispositivo o su uno smartphone tramite QR
- **Browser**: Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+

Il requisito PRF si applica solo allo slot passkey. Il kit di recupero funziona con qualsiasi browser supportato.

## Configurazione

1. Vai ad **Archivio di Configurazione** nella barra laterale, poi fai clic su **Configura Archivio di Configurazione**
2. La checklist dei requisiti verifica il browser, il 2FA e lo stato della sessione
3. Registra una passkey, poi fai clic su **Crea archivio di configurazione**. Il provider deve supportare PRF: tocchi la chiave di sicurezza due volte, una per registrarla e una per derivare le chiavi di cifratura.
   - Un **codice di recupero** viene generato insieme all'archivio e mostrato una sola volta, in un kit di recupero. Salva il kit prima che l'archivio venga creato; la configurazione non si completa senza di esso.
4. Configurazione completata. La CLI conserva il segreto di sblocco nel portachiavi del sistema operativo.

Puoi aggiungere una passkey in seguito dalla pagina Config Storage.

### Smartphone tramite QR

Un desktop senza autenticatore PRF locale può usare uno smartphone: il browser mostra un codice QR, lo smartphone approva la richiesta di passkey tramite WebAuthn ibrido e il risultato PRF sblocca l'archivio come farebbe una passkey locale. Lo slot passkey ricorda la credenziale e il trasporto con cui è stato registrato. Se un risultato PRF non riesce a sbloccare la chiave, ad esempio perché uno smartphone ha restituito un output PRF diverso da quello del dispositivo che ha registrato la passkey, la pagina chiede di registrare di nuovo la passkey invece di segnalare un errore di decifratura. Il PRF ibrido richiede iOS 18.4+ o un Android recente.

### Kit di recupero

Ogni membro riceve un kit di recupero al momento della registrazione, e la configurazione non si completa finché non è salvato. Il kit contiene il nome dell'archivio, l'email dell'account, la data di creazione, il codice a gruppi, un QR del codice e i passaggi di recupero. Un controllo di salvataggio chiede gli ultimi 4 caratteri del codice, o la scansione del suo QR, prima di proseguire con la registrazione. Non c'è modo di saltare il kit, e conservare la copia stampata al sicuro è responsabilità del membro.

- Una **passkey persa** si recupera con il kit, poi si registra una nuova passkey.
- Un **kit perso** si rigenera da una passkey funzionante; la vecchia copia stampata smette di funzionare.
- **Entrambi persi**: un proprietario o un amministratore aggiunge di nuovo il membro tramite il passaggio di consegne dei membri.

### Rete di sicurezza

Il server rifiuta di eliminare uno slot, rimuovere un membro o accettare l'uscita di un membro se l'archivio rimarrebbe con meno di due titolari di chiave e senza slot di recupero. Un titolare di chiave è un utente distinto con uno slot passkey o di recupero alla generazione di chiave corrente; i segreti macchina e le deleghe agli agenti non contano. Una copia stampata persa è invisibile al server, quindi la pagina Archivio di Configurazione consiglia un secondo titolare di chiave finché l'archivio ne ha uno solo. Se l'ultimo titolare di chiave perde sia la passkey sia il kit, l'archivio non può essere recuperato.

## Compatibilità dei Provider PRF

| Provider | Supporto PRF | Piattaforme |
|----------|:-----------:|-----------|
| YubiKey / chiavi di sicurezza FIDO2 | ✅ | Windows 11, macOS, Linux |
| iCloud Keychain | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | Android |
| 1Password | ✅ | Android, iOS |
| Dashlane | ✅ | Multipiattaforma |
| Estensione Bitwarden | ❌ | Usa una chiave hardware o un altro provider di passkey |
| Windows Hello | ❌ | Non supportato |

## Iscrizione CLI headless

Una macchina senza browser (un server, un runner CI, un daemon executor) può iscriversi a un archivio esistente con un segreto macchina:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc config remote enable --machine-secret <id>
```

Requisiti:

- Un **segreto macchina** generato tramite il portale (il browser detiene la chiave mentre la avvolge con il segreto, quindi questo passaggio non può essere headless di per sé). Il portale mostra il segreto `RM1-` una sola volta, insieme al suo id; il segreto ha come ambito l'organizzazione, un team o una singola configurazione
- Un **token API con lo scope `config:enroll`** per autenticare la chiamata

Il segreto proviene da `REDIACC_MACHINE_SECRET`, altrimenti dallo standard input quando è in pipe, altrimenti da un prompt nascosto; non è mai un argomento della riga di comando. L'iscrizione è una lettura: la CLI recupera i parametri KDF pubblici del segreto e la chiave avvolta, deriva localmente il segreto di avvolgimento e sblocca la CEK sul dispositivo. Concede al dispositivo la capacità di decifrare e sincronizzare la configurazione; non modifica l'archivio. La revoca del segreto nel portale blocca nuove iscrizioni con esso.

## Come le chiavi raggiungono la tua CLI

`rdc config remote enable` (e `rdc config rotate-cek`) consegnano alla CLI il segreto di sblocco tramite il server dell'account. La CLI e il browser non comunicano mai direttamente, quindi il procedimento funziona allo stesso modo su un server senza browser, in WSL con il browser su Windows o da uno smartphone.

1. Accedi prima con la CLI usando `rdc subscription login`. Il server associa la richiesta a quell'account.
2. La CLI crea una richiesta di breve durata e stampa un link e un **codice di abbinamento** come `7KQ2-M9XD-P4RT`. Il link conserva tutto ciò che trasporta dopo il `#`, che i browser non inviano mai a un server.
3. Apri il link in un browser qualsiasi con accesso allo stesso account. Una richiesta proveniente da un altro account viene rifiutata.
4. Digita il codice di abbinamento mostrato nel terminale quando la pagina lo chiede. Il pulsante di sblocco resta disattivato finché il codice non corrisponde.
5. Sblocca con una passkey (su questo dispositivo o su uno smartphone tramite QR) o con il kit di recupero. Il browser sigilla la chiave per la CLI e il server inoltra un blob che non può leggere.
6. La CLI decifra il blob, salva il segreto nel portachiavi del sistema operativo (keyring) e segnala il successo.

La richiesta scade dopo 10 minuti. Premi **Ctrl+C** nella CLI per annullarla: la CLI chiede al server di eliminare il link, che smette subito di funzionare, e la pagina chiede di eseguire di nuovo il comando. Se questa richiesta non arriva, il link resta utilizzabile fino alla scadenza della richiesta. Se il link viene aperto dopo la scadenza, o se un reindirizzamento di login ha eliminato la parte dopo il `#`, esegui di nuovo il comando.

Il codice di abbinamento deriva dalla chiave contenuta nel link. Se qualcuno sostituisce il link con uno proprio, il codice mostrato nel terminale non corrisponderà a quello atteso dalla pagina, e quindi non viene rilasciato nulla.

Questo protegge dalla manomissione del link e da un relay che sostituisca o falsifichi un blob. Non protegge da un server che distribuisca codice di pagina modificato: la pagina che apri è servita dal server dell'account, e le chiavi sono sicure quanto quel codice. Lo stesso livello di fiducia vale per ogni pagina del portale che gestisce la chiave di configurazione.

## Abilitazione e letture offline

`rdc config remote enable` collega la configurazione attiva all'archivio. Quando l'archivio è vuoto, l'abilitazione **lo inizializza a partire dalla configurazione locale corrente**: le risorse locali vengono inviate (push) come prima versione dell'archivio, quindi recuperate (pull) per verificare il ciclo completo. Quando l'archivio contiene già dei dati, l'abilitazione si riconcilia con esso invece di sovrascriverlo (si interrompe in caso di divergenza reale, a meno che non venga passato `--force`).

Una volta abilitata, la configurazione mantiene una **cache di lettura** completa, cifrata a riposo con lo stesso meccanismo di qualsiasi configurazione locale, così l'archivio resta utilizzabile anche quando il server dell'account non è raggiungibile:

- **Le letture funzionano offline.** Il contenuto in cache viene servito con un avviso di obsolescenza su stderr, etichettato con la versione e il timestamp memorizzati in cache (`cachedVersion` / `cachedAt`).
- **Le scritture richiedono il server e falliscono in modo sicuro.** Non esiste una coda di scrittura offline: una scrittura che non riesce a raggiungere il server fallisce indicando il server. Se un comando di scrittura ha avuto successo, la modifica è presente sul server.
- **Le modifiche concorrenti da due macchine** si risolvono tramite pull-replay-repush: il server accetta un push solo sopra la versione che sostituisce, e il push perdente viene rieseguito sulla copia aggiornata, così una modifica simultanea altrove non viene sovrascritta.
- **Una configurazione locale** (senza blocco `remote`) non è interessata da nulla di tutto ciò e funziona interamente offline.

## Cosa viene sincronizzato

Tutto in una configurazione viene sincronizzato, incluso l'ID di rete di ogni repository, tranne questi campi locali del dispositivo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, e i campi di accesso `account.accountServer` e `account.e2ePublicKey`. L'accesso e la disconnessione sono per dispositivo.

## Versioni e ripristino

Il server conserva le ultime 50 versioni di ogni configurazione.

```bash
rdc config remote versions
rdc config remote restore <version>
```

Un ripristino pubblica il vecchio contenuto come nuova versione sopra quella corrente; il numero di versione non torna mai indietro. Ogni dispositivo riceve il contenuto ripristinato al pull successivo, e il ripristino viene registrato nel log di audit.

## Rotazione delle chiavi

Ruotare la CEK dell'archivio la riavvolge con una nuova generazione:

- I **kit di recupero vengono sempre invalidati** dalla rotazione: generane e salvane uno nuovo subito dopo
- Uno slot rimasto indietro a una generazione precedente viene segnalato come obsoleto invece di fallire con un errore di decifratura poco chiaro
- I token di configurazione degli altri membri vengono revocati, e a un dispositivo che detiene ancora la vecchia chiave viene chiesto di riabilitarsi con `rdc config remote enable`

## Gestione dei Membri

L'archivio di configurazione ha scope per organizzazione. I membri vengono gestiti tramite il portale web:

- **Visualizza i membri**: Archivio di Configurazione > Membri
- **Aggiungi un membro**: attualmente solo tramite CLI (UI web pianificata)
- **Rimuovi un membro**: fai clic sul pulsante di rimozione nella pagina Membri (richiede 2FA + ri-autenticazione)

Le protezioni di sicurezza impediscono di rimuovere l'ultimo membro attivo o di rimuovere se stessi.

Le configurazioni nell'archivio sono inoltre delimitate per team, ma questa delimitazione è un **controllo di accesso lato server, non un isolamento crittografico**: un'unica CEK a livello di organizzazione cifra le configurazioni di tutti i team, ed è il server a imporre quali team un membro può leggere.

## Segreti macchina

La pagina Segreti macchina, su **/account/config-storage/machine-secrets**, serve a dare a una macchina senza interfaccia, come un server, un runner CI o un demone esecutore, l'accesso all'archivio di configurazione senza passkey. Un segreto macchina agisce come il membro che lo ha creato.

Azioni principali:

- **Crea segreto macchina** richiede un'etichetta come `build-server-1`. L'archivio deve prima essere sbloccato, perché il browser incapsula la chiave sotto il nuovo segreto. Il segreto `RM1-` e il comando di registrazione `rdc vault enable --machine-secret <id>` vengono mostrati una sola volta, e il segreto viene passato alla macchina tramite stdin o in `REDIACC_MACHINE_SECRET`, mai sulla riga di comando.
- **Leggere l'elenco.** Proprietari e amministratori vedono tutti i segreti macchina dell'archivio, gli altri membri vedono i propri, ciascuno con l'ultimo utilizzo e lo stato attivo o revocato.
- **Revoca** termina un segreto e i token di configurazione creati da esso.

## Sicurezza

**Cosa è protetto.** Le configurazioni archiviate sono confidenziali rispetto a una compromissione dello storage del server e rispetto a un operatore passivo. Ogni blob è vincolato al proprio archivio, configurazione, team e versione, quindi il server non può scambiare il blob di una configurazione con quello di un'altra né alterarlo senza che venga rilevato.

**Cosa non è protetto.** Un operatore che serve codice malevolo del portale può leggere la chiave nel browser. Un operatore può anche negare la versione più recente a un dispositivo che non l'ha mai vista.

| Il server può | Il server non può |
|---|---|
| Vedere gli id di configurazione, i team, i numeri di versione, i timestamp, le dimensioni dei blob, quanti campi una configurazione impegna e il tipo di ciascuno, e gli indirizzi IP dei client | Vedere i nomi di macchine, repository o archivi (sono offuscati) né alcun valore di configurazione |
| Rifiutare, ritardare o eliminare configurazioni e la loro cronologia | Servire il contenuto di una configurazione come quello di un'altra, o modificarlo, senza che il dispositivo lo rilevi |
| Servire una vecchia versione a un dispositivo che non ne ha mai vista una più recente | Servire alla CLI una versione più vecchia di una già vista: la CLI la rifiuta |

Altre protezioni:

- **Chiave divisa**: la decifratura richiede sia il segreto dello slot (sul dispositivo) sia il segreto del server
- **L'eliminazione richiede conoscenza**: rimuovere un valore impegnato da una configurazione richiede di dimostrare che il valore era noto, così un attore con accesso parziale non può eliminare campi silenziosamente
- **Token rotanti**: ogni richiesta fa ruotare il token di configurazione; un token è legato all'IP del suo primo utilizzo e scade dopo 7 giorni
- **Revoca**: rimuovere un membro elimina contemporaneamente i suoi slot delle chiavi e i suoi token; ciò che aveva già scaricato resta sul suo dispositivo, e una rotazione della CEK impedisce a una chiave conservata di aprire versioni successive

## Risoluzione dei Problemi

| Errore | Causa | Soluzione |
|-------|-------|-----|
| PRF non supportato | L'autenticatore non ha l'estensione PRF | Usare YubiKey, iCloud Keychain, 1Password, Dashlane o uno smartphone tramite QR |
| X25519 non supportato | Versione del browser troppo vecchia | Aggiornare a Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+ |
| Già configurato | L'archivio esiste per la tua organizzazione | Visitare /account/config-storage per gestirlo |
| Archivio di configurazione non configurato | Blob storage mancante sul server | Contattare il proprio amministratore per configurare R2/RustFS |
| Token scaduto | Nessuna attività per 7 giorni, oppure la macchina ha cambiato rete | Rinnovato automaticamente tramite l'accesso; se non c'è alcun accesso salvato, eseguire `rdc subscription login` o `rdc config remote enable` |
| La configurazione è tornata a una versione precedente | Il server ha restituito una copia più vecchia di quella già vista da questo dispositivo | Nulla è cambiato localmente; riprovare, e segnalarlo se persiste |
| Impossibile rimuovere l'ultimo membro | Bloccherebbe permanentemente l'archivio | Aggiungere prima un altro membro |
| Slot obsoleto | Lo slot risale a prima dell'ultima rotazione delle chiavi | Aggiungere di nuovo lo slot (il kit di recupero va rigenerato dopo ogni rotazione) |

## Correlati

- [Modello di sicurezza](/it/docs/security-model), chi può vedere cosa, ambito delle chiavi, agenti e cosa è recuperabile
- [Console Web](/it/docs/web-console), sbloccare l'archivio nel browser per eseguire comandi
- [Proxy ed Executor](/it/docs/proxy-and-executor), come la chiave sbloccata viene concessa a un executor
