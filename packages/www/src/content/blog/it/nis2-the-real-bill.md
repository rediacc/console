---
title: "Cosa ci hanno detto gli acquirenti nel primo ciclo di audit NIS2"
description: "I soggetti NIS2 di fascia media pagano spesso cinque strumenti sovrapposti e non riescono comunque a mostrare test di patch o di ripristino sulla produzione attuale. Una mappa delle voci di spesa che un unico piano di controllo self-hosted può sostituire, e di quelle che restano a budget."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: it
audience: "CFO, CISO e buyer di soggetti NIS2 di fascia media che rinnovano contratti di backup, DR, dati di test o conformità."
readerProblem: "Il budget per la conformità paga cinque strumenti sovrapposti, tre contratti e due log di audit, e le lacune su cui un auditor fa domande restano aperte."
benefit: "Backup, DR, copie della produzione per i test e ripristino in un unico prodotto self-hosted, con meno voci nel registro e un elenco chiaro di ciò che resta a budget."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
sourceHash: "c4870fd87350c849"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> **In breve.** I soggetti NIS2 di fascia media pagano spesso cinque strumenti di sicurezza e di gestione dei dati che si sovrappongono, e non riescono comunque a mostrare a un auditor un test di patch o di ripristino sulla produzione attuale. Sostituire con un unico prodotto self-hosted la parte di quello stack che riguarda il piano dei dati elimina fino a quattro voci di spesa e le relative voci di registro, mentre i costi di GRC, certificazione, formazione, pen test e SOC restano.
>
> - **Per chi è:** CFO, CISO e buyer che rinegoziano contratti di backup, DR, dati di test o conformità.
> - **Il problema:** backup, DR, dati di test, pen test e GRC si acquistano separatamente, si sovrappongono e lasciano aperte le stesse lacune.
> - **Il risultato:** un solo prodotto per backup, DR, copie della produzione e ripristino, una sola voce di registro per esso e un elenco chiaro di ciò che resta a budget.
> - **Un numero:** un repository di produzione da 128 GB è stato copiato in 7,2 secondi end to end nel [nostro test PocketOS](/it/blog/i-tested-rediacc-against-the-pocketos-incident), ed è questo che rende sostenibili test settimanali su dati reali.

## Il problema

Nel dicembre 2025 il BSI tedesco ha inviato 47 diffide formali a soggetti che riteneva rientrare nell'ambito di NIS2 ma che non si erano registrati, e l'ANSSI in Francia e l'ACN in Italia hanno avviato iniziative simili. La prima ondata di soggetti di fascia media è entrata nel suo primo ciclo di audit NIS2 con uno stack di sicurezza acquistato quando NIS2 non compariva ancora nelle slide di nessuno.

### Il numero macro

Lo studio 2024 di Frontier Economics per la Commissione europea ha stimato il costo annuo diretto della conformità a NIS2 nell'UE in 31,2 miliardi di euro, distribuiti su circa 160.000 soggetti. Per singola organizzazione si arriva nella fascia tra 150.000 e 250.000 euro, con settore e dimensione a determinare la variazione. Tra il 35 e il 45 percento circa va in strumenti; personale, formazione, certificazione e audit si prendono quasi tutto il resto. Nessun fornitore di strumenti riduce la quota di personale e certificazione, quindi una proposta che promette di dimezzare i costi di NIS2 di solito fa i conti solo sulla voce degli strumenti.

### Lo stack dei cinque strumenti

Uno stack tipico di fascia media comprende cinque categorie. Fasce annuali tipiche per la fascia media:

1. **Backup.** Da 15.000 a 60.000 euro. Di solito la voce di spesa più vecchia.
2. **Sito di DR o DR-as-a-service.** Da 8.000 a 35.000 euro. Testato di rado; il runbook è più speranza che abitudine.
3. **Dati di test o mascheramento.** Da 25.000 a 90.000 euro per gli strumenti con licenza. Molti team ci rinunciano e si affidano allo staging.
4. **Pen test.** Da 15.000 a 80.000 euro, automatizzato o condotto da persone. La maggior parte dei team lo fa una o due volte all'anno.
5. **Piattaforma GRC.** Da 12.000 a 60.000 euro, per il registro dei fornitori, l'attestazione dei controlli e la raccolta delle evidenze.

I cinque contratti raramente dialogano tra loro. I log di audit sono separati, i piani di uscita sono scritti separatamente e le revisioni dei fornitori le fanno persone diverse.

### Dove si sovrappone e dove lascia lacune

Il backup si sovrappone al DR (la maggior parte dei fornitori di backup vende anche il DR) e ai dati di test (le funzioni di montaggio istantaneo coprono parte del fabbisogno di dati di test). Pen test e test automatizzati vengono venduti sia come alternative sia come complementi. La GRC si integra con tutto, con profondità variabile, e questo solleva la domanda su quale evidenza faccia fede.

Le lacune contano di più, perché sono proprio quello che NIS2 porta alla luce:

- **Validazione delle patch su dati di produzione reali.** Gli strumenti di backup testano su un backup recuperato; gli strumenti di mascheramento perdono la configurazione; i pen test di solito puntano allo staging.
- **Evidenza continua di efficacia.** L'articolo 21(2)(f) si aspetta più di un test annuale, e nessuna delle cinque categorie produce di default evidenze settimanali (vedi [efficacia continua](/it/blog/nis2-effectiveness-without-theatre)).
- **Proliferazione del registro.** Ogni fornitore porta il proprio DPA, i propri sub-responsabili e il proprio piano di uscita (vedi il [post sulla supply chain](/it/blog/nis2-supply-chain-self-hosted)).
- **Notifiche ai sensi dell'articolo 23.** Le relazioni a 24 ore, 72 ore e un mese richiedono un SIEM, un SOC e una persona che sappia come presentarle.

## Cosa cambia

Rediacc copre le categorie del piano dei dati con un unico prodotto che gira sui server del cliente:

- **Backup.** Snapshot pianificati, a caldo o a freddo, verso una seconda macchina o verso lo storage ospitato da Rediacc, che riceve solo dati cifrati. Dopo la prima esecuzione vengono caricati solo i dati modificati, e la conservazione si imposta per repository ([Backup e ripristino](/it/docs/backup-restore)).
- **DR.** Gli stessi backup si ripristinano su qualsiasi macchina con un Linux supportato raggiungibile via SSH, e `rdc repo migrate orders --to spare` sposta un repository tra macchine. Il sito di DR può essere un altro server a noleggio o un rack on-premise, senza il cloud di un fornitore di DR nel percorso dei dati ([Strategia di backup incrociato](/it/docs/cross-backup)).
- **Copie della produzione per i test.** Un fork è una copia completa di un repository (dati, configurazioni, container) creata in pochi secondi e isolata dall'originale ([Aggiornamenti senza rischi](/it/docs/risk-free-upgrades)).
- **Un ripristino dimostrato.** `rdc backup verify orders --restore-test` ripristina uno snapshot con un nome usa e getta e lo confronta, così l'evidenza è un ripristino che ha funzionato, non un file che è stato caricato ([Verificare e riparare i backup](/it/docs/backup-restore-verify)).

Sono quattro categorie (backup, DR, dati di test, ripristino istantaneo) in una sola licenza, un solo insieme di decisioni di aggiornamento e una sola voce di registro.

## Come si presenta

Uno scenario di esempio. L'azienda e tutte le cifre sono inventate per mostrare la forma del cambiamento, non sono risultati misurati: un'impresa manifatturiera di 250 dipendenti classificata come soggetto importante, produzione su 4-6 server, un team di sicurezza di tre persone.

**Prima:**

- Licenza di backup, 24.000 euro all'anno
- DR-as-a-service dallo stesso fornitore, 12.000 euro all'anno
- Uno script fatto in casa di dump e copia per i dati di test, senza costi di licenza ma con mezza giornata di un ingegnere ogni due settimane
- Pen test annuale, 22.000 euro
- Piattaforma GRC, 18.000 euro all'anno

**Dopo:**

- Un solo abbonamento Rediacc per i workload self-hosted (i piani sono nella [pagina dei prezzi](/it/pricing))
- I server IaaS esistenti per primario e secondario, già a budget
- Il pen test e la piattaforma GRC restano com'erano
- Lo script per i dati di test va in pensione, e la mezza giornata quindicinale dell'ingegnere passa a un'esercitazione settimanale su una copia fresca della produzione

In questo scenario la sezione del registro dei fornitori relativa al piano dei dati scende da cinque voci a due (la licenza software e il provider IaaS), e la gestione del ripristino passa da un test annuale a ripristini settimanali marcati `proven`. Ogni insieme di contratti è diverso; vale la pena fare l'esercizio sui contratti reali prima di qualsiasi decisione.

## Prove

- **Velocità della copia:** 7,2 secondi end to end per un repository di produzione da 128 GB ([test PocketOS](/it/blog/i-tested-rediacc-against-the-pocketos-incident)). Hardware e struttura cambiano il dato.
- **Prova del ripristino:** lo stato `proven` viene impostato solo da una verifica che ha aperto contenuto reale con la passphrase ([Verificare e riparare i backup](/it/docs/backup-restore-verify)).
- **Copertura per articolo:** la mappa pubblica di ciò che Rediacc fa per ogni articolo di NIS2 e DORA è in [NIS2 e DORA](/it/docs/legal-nis2-dora).

## Limiti

La colonna di destra è più lunga di quella di sinistra. È la forma onesta di ciò che NIS2 costa.

| Eliminato da Rediacc | Ancora a budget, voce per voce |
|---|---|
| Licenza del fornitore di backup | Piattaforma GRC per registro dei fornitori, attestazione dei controlli, raccolta delle evidenze e supporto agli audit SOC 2 o ISO 27001 |
| Contratto per il sito di DR o DR-as-a-service | Audit di certificazione (ISO 27001, SOC 2, BSI C5); Rediacc stessa non è ancora certificata |
| Licenza per dati di test o mascheramento | Formazione e sensibilizzazione del personale (articolo 21(2)(g)) |
| Licenza di recupero istantaneo presso il fornitore di backup | MFA a livello aziendale; Rediacc offre la 2FA con app di autenticazione per il proprio portale, non una piattaforma MFA aziendale |
| | Pen test; Rediacc fornisce l'ambiente da testare, non i test |
| | SIEM e SOC per l'articolo 23; nei piani a pagamento Rediacc aggiunge una cronologia dell'incidente (i record dei flussi e le bozze firmate delle relazioni a fasi sono in progetto), non il livello operativo delle notifiche |
| | Il provider IaaS; Rediacc gira sull'infrastruttura, non al suo posto |
| | Le persone che gestiscono il programma |

Il mascheramento non viene sostituito nemmeno quando un team ha bisogno di dati anonimizzati per sviluppatori al di fuori del perimetro di fiducia della produzione: un fork è una copia della produzione, con i dati della produzione. Un acquirente che concluda che Rediacc sostituisce la piattaforma GRC deluderà l'auditor; le due cose fanno lavori diversi.

## Prossimo passo

Elenca le tre voci di spesa più grandi dell'anno scorso per sicurezza e infrastruttura, collocale nelle cinque categorie qui sopra e verifica quali di quelle del piano dei dati coprirebbero [Backup e ripristino](/it/docs/backup-restore) e [Strategia di backup incrociato](/it/docs/cross-backup). Le condizioni commerciali sono in [Abbonamento e licenze](/it/docs/subscription-licensing).
