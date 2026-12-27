---
title: Operazioni agentiche
description: Finding, babysitter del team, chat automatiche, etichette dello stack e Condividi un feedback nel portale web di Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: it
sourceHash: "65ce84b8bfcd76de"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Le operazioni agentiche trasformano i problemi sulle macchine di un team in lavoro che il team può vedere e affrontare. Ogni problema trovato dai controlli, come un container fermo o un backup in ritardo, apre una chat condivisa. Un advisory di sicurezza apre invece un caso, e la sua chat parte quando un membro seleziona **Risolvi con l'IA**. I controlli che trovano i problemi sono deterministici e non chiamano alcun modello. Un modello entra in funzione solo dopo il clic di una persona.

## Finding

Ogni problema è un finding con un'origine (advisory, health, backup, forensics o feedback), un codice, una gravità (info, warning, error o critical) e un soggetto. Un finding può essere open, fixing, fixed, snoozed o dismissed. Quando un finding si risolve, la sua chat viene contrassegnata come risolta e conservata.

Ogni codice corrisponde a una classe di correzione che limita l'autonomia dell'agente:

- **Auto-safe.** Riparazioni a basso rischio, come riavviare un container o ripulire le immagini inutilizzate. Vengono eseguite con un membro del team presente e all'interno di una [finestra senza presidio](/it/docs/agentic-operations-unattended).
- **Auto-with-backup.** Viene eseguita solo dopo uno snapshot riuscito e dopo che una persona ha risposto alla scheda di domanda.
- **Operator-only.** La chat stampa il comando esatto e non lo esegue mai.

Le correzioni degli advisory non sono mai automatiche ([Avvisi di sicurezza](/it/docs/security-advisories)).

Il server conserva solo codici, gravità, stati e soggetti sottoposti a hash. I nomi dei repository, dei container e le righe di log restano nel corpo cifrato della chat, leggibile solo con la configurazione sbloccata. Un errore di backup arriva come codice motivo, e il suo dettaglio in testo libero viene cifrato sulla macchina.

## Attivare il babysitter del team

1. Un admin del team apre le impostazioni del team.
2. Imposta l'intervallo dei controlli: disattivato (predefinito), 15 minuti, 30 minuti, 1 ora o 4 ore.

I controlli girano nel browser di un membro del team che ha la console aperta e sbloccata, e senza un membro di questo tipo non viene eseguito nulla. Con un intervallo di 1 ora, un container fermato alle 09:10 apre una chat entro le 10:10. Solo una sessione sbloccata alla volta esegue i controlli.
## Chat automatiche

Ogni finding aperto, nuovo o modificato, apre o aggiorna una chat, che inizia con un testo deterministico come il container, il codice di uscita e le ultime righe di log. Le chat automatiche sono condivise con il team ed elencate nella sezione **Automatiche** della cronologia delle chat, sopra Pinned.

Una risposta è il clic di consenso che avvia il modello sul provider IA in uso. Per una correzione auto-safe, **Correggi** segna il finding come in corso di correzione per tutto il team e ne apre la chat. L'assistente ti chiede conferma prima di alcuni passaggi, e altri passaggi possono partire senza una domanda ([Chat dell'assistente](/it/docs/ai-console#assistant-chat)).

## Etichette dello stack

Le etichette dello stack indicano i componenti che un repository esegue, come nginx, postgres o php. Instradano gli avvisi di sicurezza al team giusto. Sono memorizzate in chiaro e provengono da un elenco fisso di componenti.

1. Seleziona **Proponi etichette** su un repository. Una breve conversazione con l'agente legge i file compose, le immagini e i processi in esecuzione. Un'etichetta richiede come prova un processo in esecuzione, un livello dell'immagine o un pacchetto installato, e ognuna riporta una riga di tale prova.
2. Approva, modifica o rifiuta ogni etichetta. Prima di questo non viene salvato nulla.
3. Oppure aggiungi e rimuovi i componenti dall'elenco a mano, senza l'agente.

## Condividi un feedback

**Condividi un feedback** si trova nel menu con il segno più del campo di scrittura. Dopo un arresto anomalo dell'executor, un turno fallito o un errore di pagina, la chat mostra anche una scheda che lo propone, e non avviene alcuna chiamata al modello finché la scheda non viene cliccata. L'agente pone alcune domande, poi prepara una bozza di segnalazione con i dettagli sensibili rimossi. Non viene inviato nulla finché la bozza non è approvata.

Una riga sotto la barra della chat riporta "Rediacc uses AI and can make mistakes." e rimanda a questa pagina.

## Correlati

- [Finestra senza presidio e chiave della macchina](/it/docs/agentic-operations-unattended)
- [Avvisi di sicurezza](/it/docs/security-advisories)
- [L'IA nel portale web](/it/docs/ai-console)
