---
title: Archivio di Configurazione
description: Sincronizzazione cifrata lato client della configurazione con chiavi di sblocco, chiavi di approvazione e kit di recupero
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: it
sourceHash: "d7d21ab1892d2c84"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Archivio di Configurazione

L'archivio di configurazione mantiene sincronizzate le configurazioni CLI di un'organizzazione tra dispositivi e membri del team. Una chiave dell'organizzazione cifra sul dispositivo le configurazioni di tutti i team, e il server conserva solo testo cifrato. Il server non detiene mai la chiave dell'organizzazione, quindi non decifra mai una configurazione. La sezione [Sicurezza](#security) spiega esattamente da cosa questo protegge e da cosa no.

## Come si combinano le chiavi

- **Chiave dell'organizzazione.** Una chiave per organizzazione apre tutte le configurazioni. Ogni membro ha la propria copia sigillata.
- **Coppia di chiavi personale.** Ogni membro ha una coppia di chiavi personale. La chiave dell'organizzazione è sigillata con la sua metà pubblica, e le chiavi di sblocco del membro aprono la metà privata.
- **Chiavi di sblocco.** Una passkey con supporto PRF, oppure il codice di recupero. Una qualsiasi delle chiavi di sblocco di un membro apre la configurazione.
- **Chiavi di approvazione.** Qualsiasi passkey. Una chiave di approvazione firma le approvazioni dei comandi pericolosi e non apre mai la configurazione.

## Chiavi di sblocco e chiavi di approvazione

| Ruolo | Quali passkey | Cosa fa |
|------|----------------|--------------|
| **Chiave di sblocco** | Una passkey in grado di produrre un segreto PRF: una YubiKey o altra chiave di sicurezza FIDO2, uno smartphone tramite QR, il Portachiavi iCloud, Google Password Manager, 1Password | Apre la configurazione |
| **Chiave di approvazione** | Qualsiasi passkey, Bitwarden incluso | Approva le azioni pericolose con una firma |
| **Codice di recupero** | Un codice generato `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` in un kit stampato o scaricato | Apre la configurazione quando non c'è nessuna passkey a portata di mano |

Per impostazione predefinita una passkey svolge entrambi i compiti quando può sbloccare. Un membro può richiedere per sé una chiave di approvazione separata, e un'organizzazione può richiederla a tutti, così un laptop sbloccato da solo non approva mai un comando pericoloso.

Ogni membro conserva il codice di recupero e aggiunge una seconda chiave di sblocco, per esempio una chiave di sicurezza accanto allo smartphone, in modo che perdere un dispositivo non significhi restare bloccati fuori. Le chiavi di sblocco si aggiungono e si rimuovono dalla pagina Archivio di Configurazione senza ricifrare nulla. Un'organizzazione che vuole lo sblocco solo con hardware abilita la policy **passkey obbligatoria**, che ammette soltanto passkey e codici di recupero.

Lo sblocco è per dispositivo: un nuovo dispositivo si sblocca una volta, e da quel momento le operazioni quotidiane della CLI funzionano senza toccare una passkey né digitare un codice di recupero.

## Prerequisiti

- **Autenticazione a due fattori** attiva sull'account
- Una **chiave di sblocco**: un provider di passkey con supporto PRF sul dispositivo, oppure uno smartphone tramite QR
- **Browser**: Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+

## Configurazione

1. Apri **Archivio di Configurazione** nella barra laterale, poi fai clic su **Configura Archivio di Configurazione**.
2. La checklist dei requisiti verifica il browser, la 2FA e lo stato della sessione.
3. Registra una chiave di sblocco, poi fai clic su **Crea archivio di configurazione**. Il browser crea la chiave dell'organizzazione e la coppia di chiavi personale e sigilla entrambe prima che qualsiasi cosa raggiunga il server.
4. Salva il **kit di recupero**. La configurazione non si completa senza.
5. Aggiungi una seconda chiave di sblocco e, se l'organizzazione ne richiede una separata, una chiave di approvazione.

### Smartphone tramite QR

Un desktop senza autenticatore PRF locale può usare uno smartphone: il browser mostra un codice QR, lo smartphone approva la richiesta della passkey tramite WebAuthn hybrid, e il risultato PRF sblocca come farebbe una passkey locale. Se un risultato PRF non apre la chiave, la pagina chiede di registrare di nuovo la passkey invece di segnalare un errore di decifratura. Il PRF hybrid richiede iOS 18.4+ o un Android recente.

### Kit di recupero

Ogni membro riceve un kit di recupero all'iscrizione: il nome dell'archivio, l'email dell'account, la data di creazione, il codice in gruppi, un QR del codice e i passaggi di recupero. Un controllo di salvataggio chiede gli ultimi 4 caratteri del codice, o la scansione del suo QR, prima di proseguire con l'iscrizione. Uno sblocco con il codice di recupero avvisa ogni membro dell'archivio, e il membro poi conserva il codice o lo sostituisce.

### Rete di sicurezza

Il server rifiuta di eliminare una chiave di sblocco, rimuovere un membro o accettare l'uscita di un membro quando l'archivio resterebbe con meno di due detentori di chiave e senza codice di recupero. I segreti di macchina e le concessioni agli agenti non contano come detentori di chiave. Se l'ultimo detentore di chiave perde tutte le chiavi di sblocco e il kit, l'archivio non è recuperabile.

## Compatibilità dei Provider PRF

| Provider | Chiave di sblocco (PRF) | Chiave di approvazione | Piattaforme |
|----------|:----------------:|:------------:|-----------|
| YubiKey / chiavi di sicurezza FIDO2 | ✅ | ✅ | Windows 11, macOS, Linux |
| Portachiavi iCloud | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Multipiattaforma |
| Estensione Bitwarden | ❌ | ✅ | Multipiattaforma |
| Windows Hello | ❌ | ✅ | Windows |

## Approvazioni

Un comando pericoloso è uno che modifica o elimina dati su una macchina o un repository.

- **Modalità sicura (predefinita).** Ogni comando pericoloso chiede un tocco con la chiave di approvazione. L'approvazione copre esattamente quel comando, una sola volta: un parametro cambiato o una seconda esecuzione chiede di nuovo.
- **Dangerously allow.** Disattivato per impostazione predefinita; un proprietario o amministratore dell'organizzazione lo abilita per l'organizzazione. Un membro lo attiva poi per un periodo da 15 minuti a 8 ore con un'approvazione. Un banner resta in ogni pagina fino alla fine, e termina prima se la configurazione si blocca.
- **Chiede sempre.** Le modifiche ai repository grand, l'eliminazione di interi repository e ogni comando proposto da un'IA chiedono approvazione in ogni modalità.
- **Routine pianificate.** I controlli di sicurezza e CVE, i backup e i controlli di salute vengono eseguiti da soli solo per i tipi di correzione che un amministratore ha approvato per essi, sulle macchine e sui repository approvati per essi. Tutto il resto attende una persona.

## Membri

I membri si gestiscono in **Archivio di Configurazione → Membri**.

- **Aggiungere un membro.** Il nuovo membro crea una coppia di chiavi personale nel browser. Il browser sbloccato di un amministratore le sigilla la chiave dell'organizzazione.
- **Codice di verifica.** La pagina dei membri mostra un breve codice di verifica per ogni membro, e il membro vede lo stesso codice nella propria pagina delle chiavi. Confrontare i due conferma che la chiave consegnata dal server è quella del membro stesso.
- **Rimuovere un membro.** Le chiavi e i token del membro vengono eliminati subito (richiede 2FA e riautenticazione). Dopo il prossimo cambio di chiave non riceve nulla.

Le configurazioni nell'archivio sono delimitate per team, e questa delimitazione è **controllo degli accessi lato server, non isolamento crittografico**: una chiave dell'organizzazione cifra le configurazioni di tutti i team, e il server fa rispettare quali team un membro può leggere.

## Cambio di chiave

Cambiare la chiave dell'organizzazione (dalla pagina Archivio di Configurazione, o con `rdc vault rotate-key`):

- Sigilla la nuova chiave per ogni membro attuale in automatico. I membri mantengono le loro chiavi di sblocco e il codice di recupero e non hanno bisogno di un nuovo invito.
- Ricifra ogni configurazione, la sua cronologia e la sua policy, e sostituisce il segreto del server stesso.
- Non dà nulla ai membri rimossi.
- Termina i segreti di macchina e le concessioni agli agenti, che vengono emessi di nuovo.

Un'organizzazione può scegliere invece di **reinvitare dopo un cambio di chiave**: la nuova chiave va solo all'amministratore, e ogni altro membro si unisce di nuovo tramite un invito.

## Iscrizione CLI headless

Una macchina senza browser (un server, un runner CI, un servizio dei comandi self-hosted) si iscrive con un segreto di macchina:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Requisiti:

- Un **segreto di macchina** generato nella pagina Segreti di macchina mentre l'archivio è sbloccato. Il segreto `RM1-` viene mostrato una sola volta insieme al suo id, e ha come ambito l'organizzazione, un team o una configurazione.
- Un **token API con l'ambito `config:enroll`**.

Il segreto viene da `REDIACC_MACHINE_SECRET`, altrimenti dallo standard input, altrimenti da un prompt nascosto; non è mai un argomento della riga di comando. Un segreto di macchina agisce come il membro che lo ha generato, e revocarlo nella pagina Segreti di macchina ferma le nuove iscrizioni e i suoi token.

## Come le chiavi raggiungono la CLI

`rdc vault enable` consegna una chiave di dispositivo alla CLI tramite il server dell'account. La CLI e il browser non si parlano mai, quindi funziona allo stesso modo su un server senza browser, in WSL con il browser su Windows o con uno smartphone.

1. Accedi alla CLI con `rdc auth login`. Il server lega la richiesta a quell'account.
2. La CLI stampa un link e un **codice di abbinamento** come `7KQ2-M9XD-P4RT`. Il link tiene i suoi segreti dopo il `#`, che i browser non inviano mai a un server.
3. Apri il link in un browser con accesso allo stesso account e digita il codice di abbinamento mostrato nel terminale.
4. Sblocca con una chiave di sblocco. Il browser sigilla una chiave di dispositivo per la CLI, e il server inoltra un blob che non può leggere.
5. La CLI salva la chiave di dispositivo nel portachiavi del sistema operativo e segnala il successo.

La richiesta scade dopo 10 minuti, e **Ctrl+C** nella CLI la annulla. Il codice di abbinamento deriva dalla chiave contenuta nel link, quindi un link sostituito fallisce il confronto e nulla viene rilasciato.

## Abilitazione e letture offline

`rdc vault enable` collega la configurazione attiva all'archivio. Quando l'archivio è vuoto, l'abilitazione lo popola dalla configurazione locale e la scarica di nuovo per provare l'intero percorso. Quando l'archivio ha già contenuto, l'abilitazione si riconcilia con esso e si interrompe davanti a una vera divergenza, a meno che non venga passato `--force`.

Una volta abilitata, la configurazione mantiene una cache di lettura cifrata:

- **Le letture funzionano offline**, con un avviso di obsolescenza su stderr che indica la versione e l'ora in cache.
- **Le scritture richiedono il server e falliscono in modo chiuso.** Se un comando di scrittura è riuscito, la modifica è sul server.
- **Le modifiche concorrenti** da due macchine si risolvono con pull, riesecuzione e push, quindi una modifica simultanea altrove non viene sovrascritta.
- **Una configurazione locale** (senza blocco `remote`) funziona completamente offline.

## Cosa viene sincronizzato

Tutto ciò che è in una configurazione viene sincronizzato, compreso l'ID di rete di ogni repository, tranne questi campi locali al dispositivo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` e i campi di accesso `account.accountServer` e `account.e2ePublicKey`.

## Versioni e ripristino

Il server conserva le ultime 50 versioni di ogni configurazione.

```bash
rdc vault versions
rdc vault restore <version>
```

Un ripristino pubblica il vecchio contenuto come nuova versione sopra quella corrente, e ogni dispositivo la riceve al successivo pull.

## Nel browser

- La chiave dell'organizzazione resta dentro un worker in background del browser e non può essere esportata. Un solo sblocco serve tutte le schede aperte.
- Le pagine mostrano i segreti mascherati. Viene rivelato un solo valore alla volta, per 2 minuti.
- La configurazione si blocca a richiesta, all'uscita dall'account o dopo il tempo di inattività scelto dal membro (da 5 minuti a 4 ore, 30 per impostazione predefinita), entro il massimo fissato dall'organizzazione. Un blocco termina anche le sessioni di comandi e Dangerously allow.

## Sicurezza

**Cosa è protetto.** Le configurazioni memorizzate restano riservate in caso di compromissione dello storage e del codice del server: il server non ha né la chiave dell'organizzazione, né un segreto di sblocco, né una chiave privata. Ogni configurazione è legata al proprio archivio, al team e alla versione, quindi il server non può sostituirne o alterarne una senza essere scoperto.

**Ciò che nessun progetto può impedire.** Gli strumenti per sviluppatori nel browser sbloccato della persona stessa, uno script che gira nella pagina mentre è sbloccata, un'app web malevola servita da un server non attendibile e le estensioni del browser con accesso alla pagina.

| Il server può | Il server non può |
|---|---|
| Vedere id delle configurazioni, team, numeri di versione, timestamp, dimensioni dei blob, numero e tipo dei campi e indirizzi IP dei client | Vedere i nomi di macchine, repository o storage (sono oscurati) né alcun valore di configurazione |
| Rifiutare, ritardare o eliminare configurazioni e la loro cronologia | Servire il contenuto di una configurazione come quello di un'altra, né modificarlo, senza che il dispositivo se ne accorga |
| Servire una vecchia versione a un dispositivo che non ne ha mai vista una più recente | Servire alla CLI una versione più vecchia di una che ha già visto |

Altre salvaguardie:

- **Eliminare richiede conoscenza.** Rimuovere un valore confermato richiede di dimostrare che il valore era noto, quindi un agente con accesso parziale non può scartare campi in silenzio.
- **Token rotanti.** Ogni richiesta ruota il token di configurazione; un token è legato all'indirizzo IP del suo primo utilizzo e scade dopo 7 giorni.
- **Revoca.** Rimuovere un membro elimina subito le sue chiavi e i suoi token; ciò che ha già scaricato resta sul suo dispositivo, e il prossimo cambio di chiave impedisce a una chiave conservata di aprire le versioni successive.

## Risoluzione dei problemi

| Errore | Causa | Soluzione |
|-------|-------|-----|
| PRF non supportato | La passkey non riesce a produrre un segreto PRF | Usala come chiave di approvazione; sblocca con un provider PRF o con uno smartphone tramite QR |
| X25519 non supportato | Versione del browser troppo vecchia | Aggiorna a Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+ |
| Già configurato | Esiste già un archivio per l'organizzazione | Gestiscilo su /account/config-storage |
| Token scaduto | Nessuna attività per 7 giorni, oppure la macchina ha cambiato rete | Si rinnova tramite l'accesso; altrimenti esegui `rdc auth login` o `rdc vault enable` |
| La configurazione è tornata in una versione più vecchia | Il server ha restituito una copia più vecchia di quella che questo dispositivo aveva già visto | Riprova e segnalalo se persiste |
| Impossibile rimuovere l'ultimo membro | Bloccherebbe l'archivio in modo permanente | Aggiungi prima un altro membro |
| Approvazione rifiutata | Il comando è cambiato dopo l'approvazione, oppure l'approvazione è già stata usata | Esegui di nuovo il comando e approvalo |

## Correlati

- [Modello di sicurezza](/it/docs/security-model), chi può vedere cosa, ambito delle chiavi, approvazioni e recupero
- [Console Web](/it/docs/web-console), sblocco nel browser ed esecuzione dei comandi
- [Proxy ed Executor](/it/docs/proxy-and-executor), come il servizio dei comandi esegue un comando
