---
title: "Conformità GDPR"
description: "Come l'architettura self-hosted di Rediacc corrisponde ai requisiti del GDPR in materia di protezione dei dati e privacy."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: it
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Il Regolamento generale sulla protezione dei dati (GDPR) disciplina come vengono raccolti, trattati e conservati i dati personali delle persone nell'UE. Testo integrale: [Regolamento (UE) 2016/679](https://gdpr-info.eu/).

Rediacc è self-hosted, quindi i dati dei repository restano sulle macchine del cliente, e il cliente decide cosa contengono. Questa pagina associa gli articoli rilevanti al comportamento del prodotto. La responsabilità legale resta al titolare del trattamento.

## Corrispondenza con gli articoli

| Articolo | Requisito | Funzionalità di Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principi | Minimizzazione, integrità, riservatezza | Un fork viene creato sulla stessa macchina senza trasferimento di rete. Ogni repository è cifrato a riposo con una propria chiave. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), cancellazione | Eliminare i dati personali su richiesta | `rdc repo delete` arresta un'app, e la sua macchina rimuove il disco dopo almeno 7 giorni, oppure subito quando una persona aggiunge `--now`. Vedi Cancellazione qui sotto. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), by design | Privacy per impostazione predefinita | La cifratura è sempre attiva. Ogni repository è isolato dagli altri. L'archivio di configurazione è cifrato sul client. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), responsabile del trattamento | Trattamento da parte di terzi | Fork e clone restano sulle macchine del cliente. I backup vanno verso destinazioni scelte dal cliente; lo storage in hosting di Rediacc gira presso Cloudflare, un'azienda statunitense, e li riceve cifrati. Rediacc è il responsabile del trattamento di ciò che leggono il servizio di comandi ospitato e la chat IA. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), registri | Registri dei trattamenti | Il registro di audit copre autenticazione, token API, operazioni sull'archivio di configurazione, licenze e operazioni sulle macchine, con esportazione JSON dalla pagina delle attività del portale. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), sicurezza | Misure tecniche adeguate | Cifratura a riposo, isolamento per repository, accesso alle macchine solo via SSH, token API con ambito e autenticazione a due fattori facoltativa. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), notifica di violazione | Notifica entro 72 ore | Il timer di un incidente conta 72 ore dalla presa di conoscenza, e i report a fasi mappano i loro campi sull'art. 33(3). |

## Cancellazione

Una richiesta riguarda di solito una sola persona. Elimina i record di quella persona nell'app stessa. Le copie fatte in precedenza li contengono ancora: i fork, i backup e i dischi elencati qui sotto.

`rdc repo delete` arresta un'app, e la sua macchina conserva il volume cifrato per almeno 7 giorni, in modo che un errore si possa annullare. Per cancellare un'app senza questa attesa, una persona esegue `rdc repo delete <repo>@<machine> --now` in un terminale. Lo stesso comando mette fine all'attesa di un'app già eliminata. Il volume di un fork viene rimosso subito.

Queste cose sopravvivono al volume se non gestite:

- **Un backup cloud** scade qualche tempo dopo l'eliminazione, se una persona l'ha approvata. Dopo un'eliminazione senza questa approvazione, per esempio da parte di uno script o di un'IA, resta finché una persona non lo elimina con `rdc backup purge`. Una persona aggiunge `--now --purge-backups` per farlo eliminare prima: l'eliminazione inizia quando termina il periodo di [eliminazione ritardata](/it/docs/backup-restore-retention#delayed-destruction) impostato nell'account, per impostazione predefinita dopo 7 giorni. Con un periodo di 0 inizia subito.
- **Le voci di configurazione.** La voce di configurazione di un'app o di un fork eliminati resta, con la chiave del disco che apre i suoi backup, finché non viene eliminata definitivamente, per esempio con `rdc repo admin archive purge <name>`. Dopo `--now`, il comando mostra come cancellare anche la chiave.
- **I vecchi dischi dopo uno spostamento.** `rdc repo migrate` lascia il vecchio disco sulla vecchia macchina per almeno 7 giorni, e con `--keep-source` finché una persona non lo elimina. `rdc repo deleted list` mostra ogni disco conservato, con il primo momento in cui può essere rimosso.
- **Le copie messe da parte.** Una copia che un push o un pull ha [messo da parte](/it/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) resta finché una persona non la elimina.

Le copie su altre macchine, i backup su altre destinazioni e le esportazioni restano da rimuovere a cura del cliente.

## Notifica di violazione

Nei piani a pagamento, la risposta agli incidenti avvia i timer di 24 ore e 72 ore quando viene dichiarato un incidente. Il mese per il report finale decorre dalla notifica. I record dei flussi di rete per i repository scelti sono previsti e non sono ancora disponibili sugli account ospitati da Rediacc. Mostrano volume e destinazione, non il contenuto. Stabilire se una violazione sia notificabile, e cosa venga presentato, resta una valutazione del titolare del trattamento. Vedi [Report di incidente](/it/docs/incident-reports).

## Copie non di produzione

Un fork della produzione contiene dati di produzione. L'hook `up()` del Rediaccfile può eseguire script di sanificazione dopo un fork, come la rimozione dei dati personali dai database e dei token dalle sessioni, così le copie di sviluppo conservano la struttura senza le identità. Rediacc non esegue automaticamente tali script: sono del cliente.

## Titolare e responsabile del trattamento

Per i dati dei repository, il cliente è sia titolare sia responsabile del trattamento. Per ciò che [il servizio di comandi ospitato](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e la chat IA leggono dai repository, il responsabile del trattamento è Rediacc. Se l'organizzazione ha accettato il testo su Rediacc AI, Anthropic Ireland, Limited risponde alla chat come sub-responsabile di Rediacc, e Cloudflare, Inc. la inoltra. Rediacc gestisce il servizio account, che tratta dati dell'account come le email dei membri, i record delle licenze e gli eventi di audit, e conserva configurazioni e backup in hosting cifrati con chiavi detenute dal cliente. Il servizio gira presso Cloudflare, un'azienda statunitense, a meno che il cliente non lo esegua sul proprio server. La scelta della regione è definitiva: vedi [Regioni dei dati](/it/docs/data-regions).

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Sovranità dei dati](/it/docs/legal-data-sovereignty)
- [Archivio di configurazione](/it/docs/config-storage)
