---
title: "Java4Shell: la CPU era idonea, il server non aveva Java. Qualifica l'esposizione prima di applicare le patch."
description: "CVE-2026-114938 richiede una CPU con AVX-512 VBMI e un JDK vulnerabile. Verificare ogni precondizione ha trasformato un'emergenza di mezzanotte in un controllo in sola lettura, senza nulla da correggere e nulla di cui fare il fork."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: it
audience: "Team che eseguono container sui propri server e smistano CVE critiche sotto pressione"
readerProblem: "Un avviso critico con la prima precondizione soddisfatta sembra un'emergenza, e applicare patch a tutto di notte comporta rischi propri."
benefit: "Verifica ogni precondizione prima di cambiare qualcosa, così il team corregge ciò che è esposto e lascia stare il resto."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **In breve.** Quando arriva una CVE critica, la prima precondizione soddisfatta tende a decidere la risposta, e un team finisce per applicare patch nel cuore della notte. Per Java4Shell la CPU del nostro server era idonea, ma un controllo su tutti i 43 container in esecuzione non ha trovato traccia di Java, quindi la risposta giusta era non cambiare nulla in produzione.
>
> - Il controllo sulla CPU diceva **esposto**.
> - Il controllo sui runtime ha trovato **0 runtime Java in 43 container**, confermato da un controllo di verifica che ha trovato ciò che doveva trovare.
> - Senza nulla di vulnerabile sul server, non c'era **nulla da correggere e nulla di cui fare il fork**.

## Il problema

Il 17 novembre alcuni ricercatori hanno pubblicato **Java4Shell** (CVE-2026-114938), e Oracle e OpenJDK hanno rilasciato le correzioni lo stesso giorno. Il bug è una scrittura heap out-of-bounds nel decoder Base64 di OpenJDK compilato dal JIT. Un attaccante remoto senza account può trasformarlo in una corruzione della memoria e, nell'applicazione giusta, in esecuzione di codice.

I dettagli che contano per lo smistamento:

- **Versioni colpite:** OpenJDK 17.0.6 e successive, 21, 25 e 27, prima delle build con la correzione. Java 8 e Java 11 standard non sono colpiti.
- **Versioni corrette:** 17.0.21.1, 21.0.13.1, 25.0.5.1 e 27.0.1.1. Un runtime che riporta `17.0.21` senza il `.1` è ancora vulnerabile.
- **Precondizioni:** una CPU x86-64 con AVX-512 VBMI, un JIT che ha già compilato il decoder e un percorso dell'app che decodifica Base64 da input non fidato. ARM non è colpito.
- **Punteggio:** 9,2 secondo CVSS 4.0. Esiste una proof of concept pubblica.
- **Mitigazione:** avviare la JVM con `-XX:-UseBASE64Intrinsics`.

Una precondizione hardware è la più facile da verificare e quella a cui si è più tentati di fermarsi. Se la CPU è idonea, l'istinto dice "patch a tutto ciò che è Java stanotte", e un aggiornamento notturno fatto di fretta è un rischio a sé.

## Cosa cambia

- **Si verifica ogni precondizione.** La catena si spezza al primo anello che non regge, non al primo che corrisponde.
- **Un risultato vuoto ha bisogno di una verifica.** Un controllo che non trova nulla è affidabile solo dopo che lo stesso controllo ha trovato qualcosa che doveva trovare.
- **La produzione cambia solo quando qualcosa è esposto.** Quando il componente vulnerabile manca, il lavoro resta in sola lettura. Un fork è il passaggio di sicurezza prima di una modifica; senza modifica, non c'è nulla di cui fare il fork.

## Come si presenta

![Le tre precondizioni: la CPU è idonea, il controllo sul JDK fallisce, quindi il percorso dell'input non viene mai raggiunto](/img/blog-java4shell-preconditions.svg)

### 1. La CPU è idonea?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

Tutti e quattro i flag. Con questo solo controllo, il server sembrava esposto.

### 2. C'è del Java da correggere?

Il secondo anello è un JDK vulnerabile. Abbiamo interrogato i container di ogni repository, un repository alla volta, tramite `rdc term connect <repo>`:

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

La ricerca di `libjvm.so` intercetta le JVM incluse dentro la cartella di un'app e non presenti nel `PATH`, che è il modo in cui alcuni prodotti distribuiscono il proprio JDK. Il risultato è stato vuoto in tutti i 43 container in esecuzione. Nemmeno l'host aveva Java, e i repository fermi non contenevano immagini con Java.

### 3. Dimostrare il risultato vuoto

Lo stesso ciclo è stato eseguito di nuovo cercando `python3`, che sapevamo presente in alcuni container. Ha trovato Python ovunque doveva. Il controllo funziona; semplicemente il server non aveva Java.

### 4. Per i team che usano Java: tag fissati contro tag mobili

![Fissato contro mobile: l'immagine Elasticsearch fissata ha tenuto un JDK del 2023, i tag mobili sono stati ricostruiti con la correzione](/img/blog-java4shell-pinned-vs-floating.svg)

Le immagini pubbliche mostrano perché il tag conta. Tre giorni dopo la correzione, le immagini sui tag mobili di versione principale (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) erano state ricostruite con JDK corretti. Un tag fissato a una versione esatta come `elasticsearch:8.11.0` porta ancora il JDK 21.0.1 con cui è stato costruito nel novembre 2023, e nessuna ricostruzione di quel tag lo cambierà.

I tag fissati a una versione esatta restano la scelta giusta per le app che un team aggiorna di proposito, perché rendono visibile la versione in esecuzione. Ma la regola ha bisogno di una seconda metà: ogni versione fissata richiede un allarme che la segnali quando resta indietro.

Finché non esiste una release corretta per un prodotto fissato, il flag della JVM è la mitigazione ufficiale. Per Elasticsearch è una parola in più in `ES_JAVA_OPTS`:

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![Cosa cambia il flag: il JIT mantiene il decoder Java semplice invece dell'intrinsic AVX-512](/img/blog-java4shell-intrinsic-flag.svg)

Un flag in un file compose è un'affermazione finché la JVM in esecuzione non lo conferma. Un nodo avviato con queste opzioni elencava il flag tra i suoi argomenti JVM:

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Prove

Misurato sul nostro server di produzione il 20 novembre:

| Controllo | Risultato |
|---|---|
| Flag della CPU richiesti dal bug | 4 su 4 presenti |
| Container in esecuzione controllati | 43 |
| Runtime Java trovati | 0 |
| Controllo di verifica per `python3` | Trovato dove previsto |
| Modifiche alla produzione | Nessuna |

Il lavoro è stato condotto da un agente IA (Claude Code) tramite `rdc`, con l'accesso concesso dall'operatore prima dell'inizio della sessione. Ogni passaggio sul server è stato una lettura.

## Limiti

- **Questo server non aveva Java; altri lo avranno.** Il risultato vale per il server controllato. Un team con workload Java ha bisogno della patch o del flag di mitigazione.
- **Un controllo vede solo ciò che cerca.** I controlli qui sopra coprono `java` nel `PATH` e i file `libjvm.so` inclusi nelle app. Un runtime con un altro nome richiede una ricerca a parte.
- **La mitigazione è temporanea.** Rimuovi il flag una volta distribuita la release corretta del fornitore.
- **L'alternativa `-XX:UseAVX=2` è più ampia.** Disattiva ogni accelerazione AVX-512, e una JVM su ARM si rifiuta di avviarsi con quell'opzione, ed è per questo che il flag più mirato è la scelta predefinita migliore.

## Prossimo passo

Rediacc esegue questo tipo di controllo dell'esposizione per team e per repository; la [guida agli avvisi di sicurezza](/it/docs/security-advisories) mostra come un caso passa dall'avviso al verdetto.
