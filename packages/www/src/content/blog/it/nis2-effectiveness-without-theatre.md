---
title: "Il pen test annuale è teatro della conformità. L'articolo 21(2)(f) di NIS2 ne ha appena fatto un problema."
description: "NIS2 chiede prove che le misure di sicurezza e di ripristino funzionino sulla produzione attuale. Un'esercitazione settimanale su una copia fresca della produzione trasforma un unico test annuale in un anno di registrazioni datate."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: it
audience: "Responsabili SRE, ops manager e security engineer di soggetti essenziali o importanti NIS2 che conducono esercitazioni di ripristino e di patch."
readerProblem: "Gli auditor chiedono prove che i controlli funzionino sulla produzione attuale, e il team ha soltanto un test annuale su uno staging ormai superato."
benefit: "Un'esercitazione settimanale su una copia fresca della produzione, con registrazioni datate che un auditor può ricontrollare, condotta da un solo ingegnere."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **In breve.** La maggior parte dei team di sicurezza testa il ripristino una volta all'anno, su una copia di staging che ha smesso di somigliare alla produzione mesi prima, e l'articolo 21(2)(f) di NIS2 ora chiede prove che le misure siano efficaci. Un'esercitazione settimanale su una copia fresca della produzione sostituisce quell'unico test superato con un anno di risultati datati.
>
> - **Per chi è:** responsabili SRE, ops manager e gli ingegneri che conducono le esercitazioni in un soggetto essenziale o importante.
> - **Il problema:** "pen test annuale sullo staging" non dimostra che un controllo funzioni sul sistema effettivamente in esecuzione.
> - **Il risultato:** una routine settimanale che un solo ingegnere può eseguire: copiare la produzione, testare la modifica, dimostrare il ripristino, registrare il risultato, eliminare la copia.
> - **Un numero:** un repository di produzione da 128 GB è stato copiato in 7,2 secondi end to end nel [nostro test PocketOS](/it/blog/i-tested-rediacc-against-the-pocketos-incident).

## Il problema

Chiedi a un team SRE di medie dimensioni quando ha ripristinato per l'ultima volta un sistema intero (app, database e configurazioni) verificando che funzionasse. La risposta più comune è "nell'esercitazione a tavolino dell'anno scorso".

L'articolo 21(2)(f) di NIS2 chiede "strategie e procedure per valutare l'efficacia delle misure di gestione dei rischi di cybersicurezza". Non dice "annuale". L'articolo 21(2)(e) aggiunge la "sicurezza dell'acquisizione, dello sviluppo e della manutenzione dei sistemi informatici e di rete, compresa la gestione e la divulgazione delle vulnerabilità". Lette insieme, le due misure si aspettano che le modifiche rilevanti per la sicurezza vengano testate su un ambiente che somiglia alla produzione attuale, con la prova che il test ha prodotto un risultato.

L'articolo 21(2)(c) aggiunge la gestione dei backup e il disaster recovery. Un backup mai ripristinato è un controllo che esiste, non un controllo di cui si è dimostrato il funzionamento. La differenza tra "abbiamo un backup" e "lo abbiamo ripristinato martedì scorso e il sistema ripristinato ha superato uno smoke test" è proprio la differenza su cui oggi un auditor fa domande.

### Perché lo staging non supera la prova

Tre cose separano lo staging dalla produzione nel momento in cui un team ci fa i test.

**La forma dei dati.** La produzione ha la coda lunga: il campo note da 8.000 caratteri, la riga legacy con un NULL, il cliente che ha importato l'intero storico di un CRM. Un campione dell'1% non la contiene.

**La scala.** Una query che risponde in 50 ms su 10.000 righe può impiegare 8 secondi su 12 milioni. I bug da esaurimento delle risorse dipendono dal volume dei dati.

**La deriva della configurazione.** La produzione accumula variabili d'ambiente, segreti ruotati, certificati rinnovati e feature flag che dovevano essere spenti. Lo staging conserva la configurazione dell'estate scorsa. I bug di sicurezza vivono esattamente in quelle differenze.

Così una patch che passa sullo staging, un report di pen test pulito sullo staging e un ripristino riuscito dello staging dicono tutti meno di quanto sembri.

### Perché i team si accontentano dello staging

Gli strumenti che testano su dati reali hanno un prezzo per test. Le funzioni di recupero istantaneo dei fornitori di backup montano un backup per un test, ma ogni test resta pianificato ed eseguito da un ingegnere, quindi la maggior parte dei team lo fa una volta a trimestre. La virtualizzazione dei database dà copie realistiche dei database ma lascia fuori servizi applicativi, configurazioni e stato dei container. Gli strumenti di mascheramento risolvono il lato privacy dei dati di test, non il lato configurazione. Un "ripristino su un ambiente parallelo" costruito a mano richiede giorni per ogni esercitazione. Quando ogni esercitazione costa di più man mano che l'ambiente cresce, le esercitazioni diventano rare, e raro non è continuo.

## Cosa cambia

Quando una copia della produzione richiede pochi secondi e costa poco spazio su disco finché non diverge, un'esercitazione smette di essere un progetto. La copia (Rediacc la chiama fork) porta con sé dati, container, configurazione e hook del ciclo di vita del repository, gira isolata dall'originale e viene eliminata alla fine dell'esercitazione. Il funzionamento dei fork è descritto in [Tutorial: Fork](/it/docs/tutorial-forking).

Per un programma NIS2 ne derivano tre cose:

- **Il sistema sotto test è la produzione attuale**, copiata pochi minuti prima del test, non una copia di staging dell'estate scorsa.
- **Le esercitazioni possono essere settimanali** senza una finestra di manutenzione, perché l'originale continua a servire mentre la copia esiste.
- **Le credenziali per i servizi esterni restano fuori dalla copia** quando sono conservate come segreti del repository, così un'esercitazione non chiama un provider di pagamenti o un relay di posta con chiavi live ([Segreti del repository](/it/docs/repositories-secrets)).

## Come si presenta

Una routine settimanale per un repository di produzione, eseguita da un solo ingegnere. Qui il repository si chiama `orders`.

**1. Copia la produzione.** Il tag riporta la settimana ISO, così la registrazione si spiega da sola.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Applica alla copia la modifica da testare.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

La sessione gira soltanto dentro la copia. L'isolamento tra repository è descritto in [Architettura](/it/docs/architecture).

**3. Esegui lo smoke test del team sull'URL della copia.** Questo passaggio spetta al team: endpoint di salute, login, una transazione reale.

**4. Dimostra il ripristino.** Ripristinare uno snapshot con un nome usa e getta e confrontarlo dimostra che il backup si apre e corrisponde:

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` ripristina lo snapshot con un nome temporaneo, lo confronta ed elimina la copia. `rdc backup check orders` apre uno snapshot recente con la passphrase e ripristina un file. Uno snapshot che supera la verifica viene marcato `proven` ([Verificare e riparare i backup](/it/docs/backup-restore-verify)).

**5. Registra e fai pulizia.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

Quando l'esercitazione passa dalla console web o da `rdc --proxy`, ogni passaggio compare con il suo risultato nella [cronologia delle esecuzioni](/it/docs/portal-runs) dell'organizzazione, così il fork, la sessione di test, la verifica e l'eliminazione formano un'unica traccia datata. A parte, le modifiche di configurazione, i rifiuti e le rivelazioni fatte tramite `rdc` vengono scritti in un file di log locale, concatenato riga per riga, che `rdc config audit verify` controlla ([Registro di audit](/it/docs/ai-agents-safety-audit)).

Un ingegnere che esegue questa routine ogni settimana chiude l'anno con 52 registrazioni datate di esercitazioni invece di una.

### Quando si verifica un incidente

L'articolo 23 di NIS2 fissa tre scadenze: un preallarme entro 24 ore, una notifica entro 72 ore e una relazione finale entro un mese da tale notifica. L'orologio corre mentre il team sta ancora ripristinando il servizio.

Il compromesso abituale è ripristinare per servire i clienti, oppure congelare tutto per conservare le prove. Una copia elimina il compromesso: fai il fork del repository compromesso per conservarne lo stato per l'analisi, e rimetti in piedi il servizio dall'ultimo backup pulito accanto a esso.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

Nei piani a pagamento, un incidente dichiarato fa partire gli orologi delle 24 ore e delle 72 ore, e il mese per la relazione finale decorre dalla notifica. Le tre relazioni a fasi come JSON firmato, STIX 2.1 o PDF sono previste e non sono ancora disponibili sugli account ospitati da Rediacc ([Report sugli incidenti](/it/docs/incident-reports)). I record dei flussi di rete sono previsti e non sono ancora disponibili sugli account ospitati da Rediacc. Mostrano volume e destinazione, non il contenuto ([Analisi forense](/it/docs/forensics)).

## Prove

- **Velocità della copia:** un repository di produzione da 128 GB è stato sottoposto a fork in 7,2 secondi end to end, su una macchina di produzione con il disco quasi pieno ([test PocketOS](/it/blog/i-tested-rediacc-against-the-pocketos-incident)). Hardware e strutture di repository diversi danno numeri diversi; la routine va cronometrata sul repository più grande del team.
- **Prova del ripristino:** uno snapshot è `proven` solo dopo che `rdc backup check orders` o `--restore-test` ha aperto contenuto reale con la passphrase ([Verificare e riparare i backup](/it/docs/backup-restore-verify)).
- **Prova di manomissione:** il log di audit locale concatena ogni riga a quella precedente, quindi una riga modificata o eliminata spezza la catena da quel punto in poi ([Registro di audit](/it/docs/ai-agents-safety-audit)).

## Limiti

| Cosa offre Rediacc | Cosa resta al team |
|---|---|
| Una copia fresca e isolata della produzione per ogni esercitazione | Il pen test vero e proprio: i test li fa ancora un red team o una società specializzata |
| Test di ripristino che marcano uno snapshot come `proven` | Gli smoke test e che cosa significa "funzionante" per ogni app |
| Una cronologia datata di ogni comando eseguito tramite la console web o `--proxy` | I runbook: quando fare il fork, quando fare il failover, quando avvisare i clienti, quando chiamare le forze dell'ordine |
| Orologi degli incidenti e bozze firmate delle relazioni previste (piani a pagamento) | Decidere se un incidente va notificato, e notificarlo all'autorità |
| In progetto per i piani a pagamento: record dei flussi e avvisi di anomalia sui repository con la cattura attiva | Un SIEM e un SOC 24x7: oggi non è disponibile alcun connettore per Splunk, Datadog o Sentinel |

Altri due limiti. Un fork condivide il kernel dell'host, quindi gli aggiornamenti del kernel e del sistema operativo non si testano in questo modo. E una copia fatta mentre l'app gira è crash-consistent, lo stesso stato che si avrebbe dopo un'interruzione di corrente, quindi il recupero del database all'avvio fa parte di ciò che l'esercitazione mette alla prova.

Se la risposta a "chi gestisce il SIEM, il SOC e la notifica ai sensi dell'articolo 23" è "ancora nessuno", quella conversazione viene prima di qualsiasi strumento per le esercitazioni.

## Prossimo passo

Leggi la mappa articolo per articolo in [NIS2 e DORA](/it/docs/legal-nis2-dora), poi esegui il passaggio 1 della routine su un repository con [Tutorial: Fork](/it/docs/tutorial-forking). Il punto di vista degli acquisti è nel [post sulla supply chain](/it/blog/nis2-supply-chain-self-hosted), e quello del budget è in [il conto reale](/it/blog/nis2-the-real-bill).
