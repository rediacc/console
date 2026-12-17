---
title: "Conformità ISO 27001"
description: "Come Rediacc corrisponde ai controlli dell'Annex A di ISO 27001 per gestione degli asset, crittografia, backup, logging e sicurezza di rete."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: it
sourceHash: "b908cd695dff320c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

ISO/IEC 27001:2022 è lo standard internazionale per i sistemi di gestione della sicurezza delle informazioni (ISMS). Riferimento: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc è uno dei componenti dei controlli tecnici di un ISMS. Non copre ogni controllo e non certifica un'organizzazione. La tabella associa i controlli che supporta.

## Corrispondenza con l'Annex A

L'edizione 2022 raggruppa l'Annex A in controlli organizzativi, sulle persone, fisici e tecnologici. Le etichette qui sotto indicano l'argomento del controllo.

| Argomento del controllo | Funzionalità di Rediacc |
|---------------|--------------------|
| Inventario degli asset | Ogni repository ha un GUID univoco. `rdc machine status <machine> --repositories` elenca i repository di una macchina. |
| Crittografia | Ogni repository è cifrato a riposo con una propria chiave. Le operazioni remote girano su SSH. L'archivio di configurazione è cifrato sul client. |
| Controllo degli accessi | Chiavi SSH, token API con vincolo all'IP e ambito per team, autenticazione a due fattori facoltativa. |
| Backup | `rdc repo push` e `rdc repo pull` verso destinazioni cifrate. `rdc repo admin validate` controlla l'integrità. Vedi [Destinazioni di backup](/it/docs/backup-destinations). |
| Logging e monitoraggio | Il registro di audit registra autenticazione, token API, archivio di configurazione, licenze e operazioni sulle macchine. `rdc machine status` mostra lo stato di salute delle macchine. |
| Sicurezza di rete | Un daemon Docker e una rete per repository, quindi i repository non comunicano tra loro. |
| Sviluppo sicuro | Un fork offre ambienti di test con parità con la produzione. Un fork contiene comunque dati di produzione se non viene sanificato. |

## Gestione degli asset

Ogni repository è un asset distinto:

- Ha un GUID assegnato alla creazione.
- `rdc machine status <machine> --repositories` mostra i repository per macchina.
- Le relazioni tra fork registrano l'origine di un ambiente clonato.

## Gestione delle modifiche

Il flusso dei fork si adatta a un processo di modifica:

1. **Fork.** `rdc repo fork` copia il repository di produzione.
2. **Test.** Applica e convalida la modifica sul fork.
3. **Promozione.** `rdc repo promote` porta il fork in produzione al posto dell'originale.
4. **Audit.** Il registro di audit registra ogni operazione con un timestamp e l'identità di chi l'ha eseguita.

Il registro di audit mostra cosa è stato fatto, non se la modifica sia stata approvata. L'approvazione resta nel processo proprio dell'organizzazione.

## Monitoraggio

- L'esportazione del registro di audit supporta le revisioni periodiche della sicurezza.
- `rdc machine status <machine> --system` mostra lo stato di salute della macchina.
- `rdc repo admin validate` verifica l'integrità di un repository dopo uno spegnimento imprevisto o un backup.

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Architettura](/it/docs/architecture)
- [Repository](/it/docs/repositories)
