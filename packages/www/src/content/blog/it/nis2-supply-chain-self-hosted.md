---
title: "L'articolo 21(2)(d) è una questione di fornitori. Il self-hosting accorcia la risposta."
description: "L'articolo 21(2)(d) di NIS2 iscrive nel registro dei fornitori ogni fornitore presente nel percorso dei dati. Quando backup e copie girano sui server del cliente e la chiave resta al cliente, il registro si accorcia e le domande difficili diventano più semplici."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: it
audience: "CISO e responsabili degli acquisti di soggetti essenziali o importanti NIS2 che rinnovano contratti di backup, DR o trattamento dei dati."
readerProblem: "Ogni fornitore SaaS nel percorso dei dati aggiunge al registro dei fornitori quattro voci che l'acquirente deve valutare, monitorare ed essere in grado di sostituire."
benefit: "Backup, ripristino e copie della produzione che girano sui server del cliente, con la chiave di cifratura in mano al cliente, così il fornitore del software è una voce di licenza e non un responsabile del trattamento."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
sourceHash: "73c45bc6de08dde5"
sourceCommit: "ba89aed61ae17a5a809f928bf9a9d4416d45f863"
translatedFrom: en
---

> **In breve.** L'articolo 21(2)(d) di NIS2 porta i fornitori presenti nel percorso dei dati all'attenzione del consiglio di amministrazione, e la maggior parte delle soluzioni di backup ne iscrive quattro alla volta nel registro dei fornitori. Quando il piano dei dati gira sui server del cliente e la chiave è in mano al cliente, il fornitore del software esce dal percorso dei dati e il registro si riduce.
>
> - **Per chi è:** CISO e responsabili degli acquisti che rinegoziano accordi di backup, DR o trattamento dei dati.
> - **Il problema:** un fornitore di backup SaaS porta nel registro la sua applicazione, il suo cloud, la sua custodia delle chiavi e i suoi sub-responsabili, e l'acquirente può negoziare un solo contratto.
> - **Il risultato:** il rapporto con il fornitore diventa una licenza software. Il provider dei server resta nel registro, come già era.
> - **Un numero:** nel registro di esempio qui sotto, la sezione backup passa da un fornitore critico con quattro sub-responsabili a una voce IaaS critica e a una licenza non critica.

## Il problema

Nel 2020 Blackbaud, un fornitore SaaS per enti non profit e scuole, ha subito una violazione del suo ambiente di backup. Più di 13.000 organizzazioni clienti sono state avvisate a cose fatte. Gli accordi che sono seguiti hanno incluso 49,5 milioni di dollari ai procuratori generali degli stati e una multa SEC di 3 milioni di dollari per comunicazioni fuorvianti. Ognuno di quei clienti aveva un Data Processing Agreement, molti avevano letto il report SOC 2 e molti avevano il fornitore in un registro dei rischi, con una classe e un responsabile. Niente di tutto questo ha fermato l'effetto a cascata, perché i dati stavano dal lato del fornitore.

### Cosa chiede il 21(2)(d)

La direttiva chiede ai soggetti di adottare misure che comprendano "d) sicurezza della catena di approvvigionamento, compresi aspetti relativi alla sicurezza riguardanti i rapporti tra ciascun soggetto e i suoi diretti fornitori o fornitori di servizi".

Per un acquirente contano due punti. Primo, l'obbligo è in capo al soggetto, non al fornitore: l'ISO 27001 o il SOC 2 di un fornitore sono un elemento della valutazione del rischio, non la sostituiscono. Secondo, la prassi attesa va oltre il contratto. Il regolamento di esecuzione (UE) 2024/2690 della Commissione descrive un registro dei fornitori ICT, classificati per criticità, valutati per il rischio verso operazioni e dati, e rivalutati con una cadenza stabilita, compresi i fornitori dei fornitori. In pratica ogni fornitore con accesso logico ai dati di produzione deve essere censito, valutato, monitorato e sostituibile. "Sostituibile" è il punto in cui la maggior parte delle soluzioni cede.

### I quattro livelli dietro un contratto SaaS

Quando un prodotto di backup SaaS scrive un record, quattro livelli lo toccano:

1. **L'applicazione del fornitore.** Il codice che acquisisce e instrada i dati, gestito e aggiornato dal fornitore.
2. **Il cloud del fornitore.** La region dell'hyperscaler o il data center in cui gira, spesso con un accordo di sub-trattamento.
3. **La custodia delle chiavi del fornitore.** Le chiavi che proteggono i dati a riposo. Di solito le detiene il fornitore; le "chiavi gestite dal cliente" spesso vivono comunque in un KMS cloud che l'IAM del fornitore può chiamare.
4. **I sub-responsabili del fornitore.** CDN, osservabilità, fatturazione e strumenti di supporto che possono trasportare i dati o metadati che li riguardano.

Ogni livello è una voce del registro con il proprio storico di incidenti. Rinnovare il contratto SaaS rinnova tutti e quattro, e solo il primo è negoziabile. I prodotti di backup SaaS moderni hanno migliorato la separazione delle chiavi e offrono chiavi fornite dal cliente (BYOK) nei livelli più alti, ma la forma a quattro livelli resta la stessa: una violazione in qualsiasi livello raggiunge tutti i clienti insieme, perché i dati di ogni cliente stanno dallo stesso lato del confine.

## Cosa cambia

Con Rediacc il piano dei dati gira su server controllati dal cliente. Lo strumento a riga di comando gira sulla workstation dell'operatore e raggiunge le macchine del cliente via SSH; il componente sul server del cliente svolge lì il lavoro. L'operatore non accede mai all'infrastruttura di Rediacc per fare il backup, il ripristino o la copia di un repository. L'architettura è descritta in [Architettura](/it/docs/architecture).

Per il registro ne derivano tre cose:

- **Nessun cloud Rediacc nel percorso dei dati.** I backup vanno su una seconda macchina controllata dal cliente, oppure sullo storage di backup ospitato da Rediacc, che riceve solo dati cifrati.
- **La chiave resta al cliente.** La credenziale di cifratura di ogni repository è conservata nella configurazione dell'operatore e, con lo strumento a riga di comando usato come descritto qui, non viene mai inviata a Rediacc in forma leggibile ([File di configurazione](/it/docs/architecture-config)). Non esiste un deposito delle chiavi, il che significa anche che Rediacc non può recuperare una credenziale persa.
- **Chi conserva la configurazione non può leggerla.** Quando la configurazione viene sincronizzata tramite l'account server, è cifrata sul client e il server conserva dati che non può aprire ([Archiviazione della configurazione](/it/docs/config-storage)).

Per gli operatori self-hosted, il rapporto con Rediacc è una licenza software, non un accordo per il trattamento dei dati. Un fornitore SaaS può offrire chiavi gestite dal cliente; non può offrire "non siamo nel percorso dei dati".

## Come si presenta

Una riga di registro di esempio, scritta per mostrare la forma del cambiamento. Azienda, fornitore e cifre sono inventati: un'impresa manifatturiera di 280 dipendenti classificata come soggetto importante.

| Campo | Prima: backup SaaS |
|---|---|
| Fornitore | Acme Backup SaaS |
| Classe | Critico |
| Dati trattati | Database di produzione, dati personali dei clienti, registrazioni finanziarie |
| Sub-responsabili | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Custodia delle chiavi | Gestita dal fornitore (chiavi fornite dal cliente non incluse nel livello attuale) |
| Piano di uscita | "Esportazione dei dati in CSV entro 30 giorni dalla cessazione" |

| Campo | Dopo: self-hosted su un provider IaaS |
|---|---|
| Fornitori | (1) [Rediacc](/it/legal-information), licenza software; (2) il provider IaaS |
| Classe | (1) Non critico, nessun piano dei dati; (2) Critico, piano dei dati sotto il controllo del cliente |
| Dati trattati | (1) Nessuno; (2) Volumi cifrati, chiavi detenute dal cliente |
| Sub-responsabili | (1) Nessuno per l'uso self-hosted; (2) quelli elencati nel DPA del provider IaaS |
| Custodia delle chiavi | Cliente |
| Piano di uscita | `rdc repo pull orders --from-machine backup-1` dalla seconda macchina, oppure `rdc backup restore orders@server-1 -m server-1 --as orders-restored` da uno snapshot archiviato |

La voce critica passa al provider IaaS, un rapporto che la maggior parte dei team già valuta e per cui ha già un DPA. Il fornitore del software diventa una voce di licenza.

## Prove

- **Percorso dei dati:** in una configurazione self-hosted, la workstation, il server del cliente e la destinazione di backup del cliente sono gli unici luoghi in cui transitano i dati del repository ([Architettura](/it/docs/architecture)).
- **Custodia delle chiavi:** le credenziali dei repository vivono nella configurazione dell'operatore; l'archivio di configurazione sincronizzato contiene solo dati cifrati dal client ([Archiviazione della configurazione](/it/docs/config-storage)).
- **Mappa articolo per articolo:** cosa Rediacc copre e cosa non copre per ogni articolo di NIS2 e DORA è pubblico in [NIS2 e DORA](/it/docs/legal-nis2-dora).

## Limiti

Il self-hosting cambia l'elenco dei fornitori; non lo cancella.

- **Gli altri fornitori restano.** Il provider dell'hardware o dell'IaaS, l'hypervisor, il sistema operativo, il registry dei container e ogni immagine di base restano voci del registro.
- **Ancora nessuna certificazione.** Oggi Rediacc non ha ISO 27001, SOC 2 o BSI C5. L'argomento del percorso dei dati restringe ciò che quelle certificazioni dovrebbero coprire, ma non le sostituisce per un acquirente che le richiede come condizione.
- **La GRC resta al team.** Rediacc tiene un log locale concatenato tramite hash delle modifiche di configurazione, dei rifiuti e delle rivelazioni fatte tramite `rdc`, che `rdc config audit verify` controlla ([Registro di audit](/it/docs/ai-agents-safety-audit)). Non fornisce un registro dei fornitori, un framework di controlli o la raccolta delle evidenze; queste vengono ancora da una piattaforma GRC.
- **Le opzioni ospitate sono una scelta.** I team che scelgono lo storage di backup ospitato da Rediacc o la console ospitata aggiungono Rediacc come fornitore di servizi per quella parte. I backup ospitati restano cifrati. La console ospitata [apre parti della configurazione](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e gestisce i comandi e i loro risultati in forma leggibile mentre lavora.
- **Una credenziale persa è persa.** Senza deposito delle chiavi, il backup delle credenziali spetta al cliente.

### Sei domande per qualsiasi fornitore "pronto per NIS2"

1. **Dov'è la chiave dei nostri dati a riposo?** "Nel nostro HSM" o "in un KMS che possiamo chiamare" mette il fornitore nella catena delle chiavi.
2. **Chi, presso il fornitore, potrebbe tecnicamente leggere i nostri dati, a prescindere dal contratto?** Non chi è autorizzato a farlo; chi potrebbe, con il log di audit spento.
3. **Il ripristino viene testato su una copia reale della produzione o su dati sintetici?** Nel secondo caso si testa l'integrità dei file, non il recupero (vedi [efficacia continua](/it/blog/nis2-effectiveness-without-theatre)).
4. **La traccia di audit dice se ha agito una persona o un agente IA?** L'attività degli agenti cresce in fretta, e un log che non sa distinguerli verrà letto come una lacuna.
5. **Quali sub-responsabili hanno accesso logico, metadati compresi?** Fatturazione, osservabilità e strumenti di supporto di solito vedono i metadati, che possono rivelare la struttura anche quando il contenuto è cifrato.
6. **Cosa succede al percorso dei dati se il fornitore viene acquisito da un compratore extra UE?** Una garanzia di residenza oggi non è una promessa per i prossimi tre anni.

Un fornitore che risponde a quattro domande su sei e indica apertamente le altre due è più credibile di uno che risponde a tutte e sei con sicurezza.

## Prossimo passo

Disegna i quattro livelli del tuo attuale fornitore di backup e sottoponilo alle sei domande, poi confronta con la mappa articolo per articolo in [NIS2 e DORA](/it/docs/legal-nis2-dora). La residenza dei dati è trattata in [Sovranità dei dati](/it/docs/legal-data-sovereignty), e il lato dei costi in [il conto reale](/it/blog/nis2-the-real-bill).
