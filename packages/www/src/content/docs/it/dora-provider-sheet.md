---
title: "Scheda informativa del fornitore per DORA"
description: "I dati del fornitore che un'entità finanziaria riporta nel proprio registro delle informazioni DORA: identità legale, servizi, ubicazione dei dati, subappaltatori, termini di preavviso e legge applicabile."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: it
sourceHash: "2e99d5a345f79c07"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Questa scheda raccoglie ciò che un'entità finanziaria soggetta al [Regolamento (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) di norma riporta nel proprio registro delle informazioni su un fornitore terzo di servizi TIC (Regolamento di esecuzione (UE) 2024/2956, modelli B_02.02, B_05.01 e B_05.02). Descrive ciò che Rediacc offre oggi. Le funzionalità pianificate e non ancora rilasciate sono indicate come tali. La classificazione del servizio, la valutazione di criticità e il registro stesso restano in capo all'entità finanziaria. Per la corrispondenza normativa, vedi [NIS2 e DORA](/it/docs/legal-nis2-dora).

## Identità del fornitore

| Campo | Valore |
|---|---|
| Denominazione legale | {{legalName}} |
| Paese di registrazione | Estonia |
| Registro | {{registerName}} |
| Codice di registro | {{registryCode}} |
| EUID | Da confermare con l'estratto del registro delle imprese estone; fornito su richiesta |
| Partita IVA | {{vatNumber}} |
| Sede legale | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonia |
| LEI | Non posseduto |

## Servizi e ubicazione dei dati

### Servizi e tipologie di registro

| Servizio | Che cos'è | Tipo di servizio nel registro |
|---|---|---|
| Servizio account in hosting | Il portale account e l'API su `<region>.rediacc.cloud`: accesso, organizzazioni, abbonamenti, emissione delle licenze, archiviazione cifrata della configurazione, archiviazione dei backup in hosting, registri degli incidenti, il servizio di comandi ospitato e l'Assistente IA. | S19, servizio in hosting |
| Software on-premise | La CLI `rdc` e l'agente Rediacc sul server, eseguiti dall'entità finanziaria sulle proprie macchine. Sulle stesse macchine restano i dati dei repository. | S13 (licenza software) con S03 (gestione e supporto di progetti TIC) quando si acquista il supporto |

Le righe pertinenti dipendono da ciò che l'entità finanziaria utilizza. Le tipologie di registro sono una corrispondenza suggerita. La scelta definitiva spetta all'entità, secondo le proprie regole di registro.

### Opzione on-premise

Repository, relativi daemon Docker e dati girano su macchine gestite dall'entità finanziaria, e `rdc` le raggiunge via SSH. Rediacc tratta i dati dei repository in esecuzione solo quando l'entità usa [il servizio di comandi ospitato](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) o l'Assistente IA. I backup in hosting, quando usati, sono archiviati da Rediacc cifrati con chiavi detenute dal cliente. L'uso del servizio account in hosting resta facoltativo per le funzioni di licenza, configurazione e backup. Vedi [Architettura](/it/docs/architecture) e [Sovranità dei dati](/it/docs/legal-data-sovereignty).

### Ubicazione dei dati

Un account risiede in una sola regione e vi rimane. La regione si sceglie alla registrazione e non può essere cambiata in seguito.

| Regione | Dominio | Ubicazione | Garanzia di collocazione |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Unione europea | Archiviazione di configurazioni, backup in hosting e file di audit sotto la giurisdizione UE, garantita da Cloudflare. La collocazione del database è un'indicazione di posizione. |
| Stati Uniti | `us.rediacc.cloud` | Nord America orientale | Indicazioni di posizione, al meglio delle possibilità |
| Asia-Pacifico | `asia.rediacc.cloud` | Asia-Pacifico | Indicazioni di posizione, al meglio delle possibilità |

Le ubicazioni sono regioni Cloudflare, non data center nominati. L'email transazionale per la regione Asia-Pacifico parte dall'endpoint UE. Maggiori dettagli in [Regioni dei dati](/it/docs/data-regions).

## Subappaltatori e termini di preavviso

### Subappaltatori

L'elenco corrisponde alla sezione 7 dell'[Accordo sul trattamento dei dati](/it/data-processing-agreement). Tutte le voci sono subappaltatori diretti di Rediacc (livello 1 nella catena). L'Accordo sul trattamento dei dati non indica livelli successivi.

| Subappaltatore | Paese | Livello | Funzione |
|---|---|---|---|
| Cloudflare, Inc. | Stati Uniti; rete globale | 1 | Hosting del portale account e dell'API (Workers), del database degli account (D1), dello storage di backup ospitato da Rediacc e dello storage di oggetti (R2), distribuzione dei contenuti, DNS, protezione dai bot nei moduli (Turnstile), i container del servizio di comandi ospitato e dell'Assistente IA, e l'archiviazione dei rapporti di attività (Analytics Engine). Solo se il cliente ha accettato il testo su Rediacc AI: inoltro della chat ad Anthropic (AI Gateway), e il log di queste richieste, senza domande e risposte |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | La regione AWS che serve la regione dell'account | 1 | Invio delle email transazionali, come link di accesso, avvisi e fatture |
| Hostinger | Unione europea (server virtuali) | 1 | Endpoint di telemetria e osservabilità che riceve i dati di telemetria e i log del servizio |
| Anthropic Ireland, Limited | Irlanda; trattamento negli Stati Uniti, in Europa, in Asia e in Australia, archiviazione negli Stati Uniti; per controlli di sicurezza, supporto e incidenti di sicurezza anche in altri paesi in cui opera Anthropic o il suo gruppo | 1 | Solo se il cliente ha accettato il testo su Rediacc AI: risposta alla chat con un modello di IA |

Un fornitore di modelli che un cliente collega all'Assistente IA o al proprio agente IA non è un subappaltatore, perché è il cliente a sceglierlo e ad avere il contratto con esso. I fornitori di Rediacc AI sono subappaltatori, perché è Rediacc a sceglierli e ad avere il contratto con essi.

### Termini di preavviso

| Evento | Termine |
|---|---|
| Aggiunta o sostituzione di un subappaltatore | Almeno 30 giorni prima della modifica, aggiornando l'Accordo sul trattamento dei dati e avvisando l'email dell'account. Un'obiezione ragionevole entro tale termine può portare alla cessazione dei servizi interessati, con rimborso delle quote prepagate. Per Rediacc AI, un proprietario o un amministratore autorizza le due società nominate nel suo testo accettandolo, ed esse possono lavorare da quel momento. |
| Modifica sostanziale delle Condizioni di servizio | Almeno 30 giorni prima dell'entrata in vigore |
| Variazione di prezzo | Almeno 30 giorni (mensile) o 60 giorni (annuale) prima del periodo di fatturazione a cui si applica |
| Rimedio a una violazione grave prima della risoluzione | 30 giorni da una comunicazione in forma testuale |
| Esportazione dei dati dell'account dopo la cessazione | Entro 30 giorni, poi cancellazione dai sistemi attivi |
| Incidente di sicurezza presso Rediacc | Preallarme entro 24 ore e notifica entro 72 ore, entrambi a partire dal momento in cui Rediacc ne viene a conoscenza, e relazione finale entro un mese dalla notifica. Vedi [Risposta agli incidenti di sicurezza](/it/docs/security-incident-response). |

Una prima notifica, al meglio delle possibilità, entro 4 ore da quando Rediacc viene a conoscenza dell'incidente, per le organizzazioni con profilo DORA, è pianificata e non ancora rilasciata. Resta un impegno di massimo sforzo e non una garanzia finché non esistono un sostituto designato e un secondo canale di allerta. Fino al rilascio, il preallarme di 24 ore vale per tutte le organizzazioni.

## Legge applicabile

Le Condizioni di servizio sono rette dalla legge della Repubblica di Estonia. Fatte salve le disposizioni delle Condizioni sulle controversie, il Tribunale della contea di Harju (Harju Maakohus) a Tallinn ha giurisdizione esclusiva. La sezione sull'arbitrato si applica solo ai clienti la cui sede principale di attività si trova negli Stati Uniti.

## Notifiche di incidente e contatti

### Contatto per gli incidenti

| Scopo | Contatto |
|---|---|
| Incidenti di sicurezza e segnalazioni di vulnerabilità | [security@rediacc.com](mailto:security@rediacc.com) |
| Domande su contratto, protezione dei dati e subappaltatori | [contact@rediacc.com](mailto:contact@rediacc.com) |

Le notifiche di incidente di Rediacc raggiungono nel portale e via email i proprietari, gli amministratori e il referente per la sicurezza di un'organizzazione interessata. Un indirizzo di contatto DORA distinto per ogni organizzazione è pianificato e non ancora rilasciato.

### Pianificato e non ancora rilasciato

- Una prima notifica, al meglio delle possibilità, entro 4 ore dalla presa di conoscenza per le organizzazioni con profilo DORA.
- Un indirizzo di contatto DORA per organizzazione come destinatario delle notifiche di incidente.
- Bozze delle segnalazioni di incidente DORA nei modelli della Commissione, per le segnalazioni proprie dell'entità finanziaria.
- Il blocco identificativo di Rediacc (denominazione legale, codice di registro, EUID, LEI se posseduto) stampato su ogni notifica di incidente.

### Che cosa resta in capo all'entità finanziaria

- Il registro delle informazioni e la relativa valutazione di criticità.
- La classificazione degli incidenti e la scelta di ciò che segnalare all'autorità competente.
- Termini contrattuali ulteriori rispetto a questa scheda, programma di test e informazioni per l'organo di gestione.
