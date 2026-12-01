---
title: Modello di sicurezza
description: Chi può vedere cosa nell'archivio di configurazione, come sono delimitate le chiavi, come vengono approvati i comandi pericolosi, a cosa possono accedere gli agenti e cosa è recuperabile.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: it
sourceHash: "40c46bd4e0729add"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Modello di sicurezza

Questa pagina spiega cosa protegge l'archivio di configurazione, quale chiave apre cosa, come vengono approvati i comandi pericolosi e a cosa può accedere ogni tipo di chiamante. Per i passaggi di configurazione vedi [Archivio di Configurazione](/it/docs/config-storage); per sessioni e token vedi [Sicurezza dell'account e API](/it/docs/account-security).

## La regola

Una chiave dell'organizzazione (la CEK) cifra le configurazioni di tutti i team. Il server conserva solo testo cifrato e non detiene mai la CEK, il segreto di sblocco di un membro né la chiave privata di un membro, quindi non decifra mai una configurazione.

## Chi può vedere cosa

![Gerarchia delle chiavi](/img/security-key-hierarchy.svg)

*Il server detiene le chiavi dell'SDK e della passphrase dell'organizzazione; solo i membri aprono la CEK.*

![Chi può vedere il contenuto della configurazione](/img/security-who-can-see.svg)

*Cosa può leggere ogni tipo di attaccante.*

Una configurazione memorizzata è cifrata su tre livelli. Il livello esterno e quello interno dipendono da chiavi del server. Il livello intermedio è la chiave propria della configurazione sotto la CEK, che solo i membri aprono: la chiave di sblocco di un membro apre la sua chiave privata personale, che a sua volta apre la sua copia sigillata della CEK.

| L'attaccante possiede | Vede il contenuto della configurazione | Perché |
|---|---|---|
| Solo una copia del database | No | I blob di configurazione risiedono nell'object storage, non nel database |
| Il database e l'object storage | No | Il livello della passphrase dell'organizzazione richiede un segreto del Worker, e il livello della CEK richiede la chiave di sblocco di un membro |
| Una compromissione completa del server | No | I livelli del server cadono, ma sul server non ci sono CEK, segreti di sblocco né chiavi private |
| Il dispositivo di un membro rimosso | Ciò che ha già scaricato | Il prossimo cambio di chiave non gli dà nulla |
| Un URL di agente trapelato | Una configurazione, come quell'utente | Vedi [Agenti e MCP remoto](#agents-and-remote-mcp) |

Il server può ancora vedere i metadati (id delle configurazioni, team, versioni, timestamp, dimensioni dei blob) e può rifiutare, ritardare o eliminare richieste. Ogni blob è legato al proprio archivio, alla configurazione, al team e alla versione, quindi il server non può sostituirne o modificarne uno senza essere scoperto, e la CLI rifiuta una versione più vecchia di una che ha già visto.

## Ambito delle chiavi

![Ambito delle chiavi](/img/security-key-scope.svg)

*Un archivio e una CEK per organizzazione; i team sono controllo degli accessi, non chiavi separate.*

- Un archivio di configurazione per organizzazione e una CEK per archivio. I team sono controllo degli accessi lato server, non isolamento crittografico.
- Ogni membro ha una coppia di chiavi personale. La CEK è sigillata con la sua metà pubblica, e ogni chiave di sblocco del membro (passkey con PRF e codice di recupero) apre la metà privata.
- Ogni configurazione ha una propria chiave di contenuto sotto la CEK. Una concessione a un agente porta la chiave di contenuto di una sola configurazione, quindi nessun'altra si apre con essa.
- La policy di autorizzazione di ogni configurazione è un record separato, sotto una chiave derivata dalla CEK.
- Un segreto di macchina iscrive una macchina headless e agisce come il membro che lo ha generato.

## Ruoli delle passkey

| Ruolo | Passkey | Scopo |
|---|---|---|
| Chiave di sblocco | Una passkey con PRF: chiave di sicurezza, telefono, Portachiavi iCloud, Google Password Manager, 1Password | Apre la configurazione |
| Chiave di approvazione | Qualsiasi passkey, Bitwarden incluso | Firma le approvazioni; non apre mai la configurazione |

Per impostazione predefinita una passkey fa entrambe le cose quando può sbloccare. Un membro, o l'organizzazione, può richiedere una chiave di approvazione separata. Ogni membro conserva il codice di recupero e una seconda chiave di sblocco.

## Approvazioni

- **Modalità sicura (predefinita).** Un tocco per ogni comando pericoloso. Ogni approvazione firma esattamente quel comando ed è valida una volta.
- **Dangerously allow.** L'organizzazione lo abilita (disattivato per impostazione predefinita). Un membro lo attiva per un periodo da 15 minuti a 8 ore; finché è attivo compare un banner, e termina quando la configurazione si blocca.
- **Chiede sempre.** I repository grand, l'eliminazione di interi repository e ogni comando proposto da un'IA.
- **Routine pianificate.** I controlli di sicurezza e CVE, i backup e i controlli di salute applicano solo i tipi di correzione che un amministratore ha pre-approvato, sulle macchine e sui repository approvati per essi; tutto il resto attende una persona.

## Cambio di chiave

Cambiare la CEK sigilla la nuova chiave per ogni membro attuale in automatico, ricifra ogni configurazione, la sua cronologia e la sua policy, e sostituisce il segreto del server stesso. I membri rimossi non ricevono nulla. Gli amministratori confrontano con ogni membro un breve codice di verifica per confermare che il server abbia consegnato la chiave reale del membro. Un'organizzazione può scegliere invece di reinvitare ogni membro dopo un cambio di chiave.

## Il servizio dei comandi

Il servizio dei comandi esegue i comandi per la [console web](/it/docs/web-console) (vedi [Proxy ed Executor](/it/docs/proxy-and-executor)).

- Il browser verifica la chiave firmata del servizio, fissata nell'app web e nella CLI, prima di sigillare qualsiasi cosa per esso.
- Ciò che il browser sigilla è legato alla sessione, all'organizzazione e alla destinazione. Le sessioni terminano dopo 30 minuti di inattività e al massimo dopo 8 ore.
- Ogni comando e il suo output sono sigillati end to end. Il servizio ospitato riceve solo ciò di cui ogni comando ha bisogno, e il lavoro non presidiato riceve solo le macchine e i repository approvati per esso.
- Una macchina senza identità host registrata viene rifiutata finché un amministratore non la registra una volta (scansione, poi conferma).

Il servizio ospitato vede solo ciò di cui un comando ha bisogno, per pochi minuti. Un servizio self-hosted e la CLI girano sugli host dell'organizzazione stessa, quindi nessun sistema Rediacc vede un segreto.

## Accesso alle macchine

Le persone raggiungono le macchine con pass macchina di breve durata: certificati SSH di circa 8 ore emessi da un'autorità detenuta dagli amministratori. Un membro rimosso perde l'accesso alle macchine alla scadenza del suo pass, o subito tramite l'interruzione di emergenza.

## Agenti e MCP remoto

![Flusso dell'MCP remoto](/img/security-remote-mcp-flow.svg)

*Una chiamata del client passa dal Worker MCP all'executor dell'organizzazione; una concessione scaduta rimanda il client a riautorizzarsi.*

Una concessione a un agente è il detentore della chiave dietro un URL di MCP remoto. Porta la chiave di contenuto di una configurazione e le chiavi di policy della configurazione del team della concessione e della configurazione a livello di organizzazione, mai la CEK, quindi un agente legge esattamente ciò che legge la sua persona.

- **Durata.** Un URL vive 7 giorni per impostazione predefinita e 30 al massimo, poi scade o viene revocato. Una concessione scaduta viene rifiutata e il client si riautorizza.
- **Ambito.** Una concessione raggiunge una configurazione e appartiene a una regione (eu, us o asia). Un URL presentato a un'altra regione viene rifiutato indicando la regione corretta e non viene mai inoltrato. Le installazioni on-premise sono una regione unica.
- **Policy.** Un agente agisce solo dove l'opt-in di una persona e il tetto della policy lo consentono entrambi, e ogni comando pericoloso che propone attende l'approvazione di una persona. Un agente non può modificare la policy, leggere valori segreti né ampliare la propria concessione.
- **Raggio d'azione.** Un URL trapelato agisce come quell'utente sulla sua unica configurazione finché non scade o viene revocato.

L'output degli strumenti arriva al provider di modelli che l'utente collega, che Rediacc non sceglie.

### On-premise

Nel percorso non c'è Cloudflare. I segreti del Worker del cloud diventano variabili d'ambiente o configurazione sull'host del cliente, quindi l'accesso all'host sostituisce il confine dei segreti del Worker della tabella sopra, e le chiamate agli strumenti girano sul servizio dei comandi del cliente.

## Policy

![Tetto della policy](/img/security-policy-ceiling.svg)

*Un agente agisce solo dove l'opt-in umano e l'intersezione delle policy di organizzazione e team lo consentono entrambi.*

La policy è un record separato, sigillato per ogni voce di configurazione con dati autenticati che legano archivio, configurazione, team, versione e generazione della chiave. Il server non può leggerla, e un record riproposto o sostituito non supera il proprio tag di integrità.

Solo un proprietario o amministratore dell'organizzazione scrive la policy dell'organizzazione, e solo un amministratore del team (o un proprietario o amministratore) scrive la policy di quel team. Una scrittura richiede 2FA, una sessione elevata e un'approvazione. Tutti i membri e ogni servizio dei comandi che li serve la leggono. Una chiave che l'organizzazione blocca viene ignorata nella policy di un team.

## Nel browser

- La CEK resta dentro un worker in background e non può essere esportata.
- Le pagine mostrano i segreti mascherati e rivelano un valore alla volta, per 2 minuti.
- Una content security policy rigorosa consente script solo dall'origine propria dell'app web.

Ciò che nessun progetto può impedire: gli strumenti per sviluppatori nel browser sbloccato della persona stessa, uno script che gira nella pagina mentre è sbloccata, un'app web malevola servita da un server non attendibile e le estensioni del browser con accesso alla pagina.

## Cosa è recuperabile

![Percorsi di sblocco e recupero](/img/security-unlock-recovery.svg)

*Ogni metodo di sblocco termina alla CEK, e il kit di recupero è obbligatorio.*

| Situazione | Recupero |
|---|---|
| Dispositivo perso | Sbloccare con la seconda chiave di sblocco, poi aggiungere un sostituto |
| Chiavi di sblocco perse | Sbloccare con il kit di recupero, poi iscrivere una nuova passkey |
| Kit perso | Rigenerarlo da una chiave di sblocco funzionante; la vecchia stampa smette di funzionare |
| Tutto perso | Un proprietario o amministratore aggiunge di nuovo il membro |
| L'ultimo detentore di chiave perde tutto | Irrecuperabile, ed è per questo che si richiedono una seconda chiave di sblocco e un secondo detentore di chiave |
| Membro rimosso | Le sue chiavi e i suoi token spariscono subito; il prossimo cambio di chiave non gli dà nulla |

Il server rifiuta l'eliminazione di una chiave di sblocco, la rimozione di un membro o l'uscita di un membro se ne risulterebbero meno di due detentori di chiave e nessun codice di recupero.
