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
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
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

## Impostazioni di sicurezza dell'organizzazione

Proprietari e amministratori impostano questi controlli per l'intera organizzazione nella pagina Sicurezza org del portale. L'esportazione per la conformità di quella pagina elenca ogni impostazione con il valore attuale, il valore a ciascun livello di sicurezza e i controlli dell'Allegato A qui sotto, così un auditor può confrontare un campione dell'esportazione con questa tabella. Vedi [Sicurezza dell'organizzazione](/it/docs/organization-security).

| Impostazione | Chiave di esportazione | Controlli dell'Allegato A |
|---|---|---|
| Richiedi l'autenticazione a due fattori | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Periodo di tolleranza per i due fattori (giorni) | `identity.twoFactorGraceDays` | A.8.5 |
| Timeout di inattività della sessione (minuti) | `session.idleMinutes` | A.8.5 |
| Durata della sessione (ore) | `session.absoluteHours` | A.8.5 |
| Durata massima dei token API (giorni) | `token.apiMaxDays` | A.5.17, A.8.5 |
| I token API devono scadere | `token.apiExpiryRequired` | A.5.18 |
| Durata massima delle autorizzazioni degli agenti (giorni) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Le IA collegate non possono chiedere di eliminare originali | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Durata massima della finestra non presidiata (ore) | `console.unattendedMaxHours` | A.8.2 |
| Email di sicurezza obbligatorie | `notice.mandatorySecurityMails` | A.8.15 |
| Domini di invito | `membership.inviteDomains` | A.5.16 |
| Blocco per inattività dell'archivio, massimo (minuti) | `config.maxIdleLockMinutes` | A.8.5 |
| Finestra di approvazione, massimo (minuti) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Consenti a proprio rischio | `config.dangerousAllow` | A.8.2 |
| Reinvita dopo un cambio di chiave | `config.reinviteAfterKeyChange` | A.5.18 |
| Livello minimo di verifica aggiuntiva | `config.stepupMinimum` | A.5.17, A.8.5 |
| Modalità IA disattivate | `console.aiModesDisabled` | A.8.2 |
| Validità del pass SSH (giorni) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Rilevamento del repository da parte di un'altra organizzazione | `repository.takeover` | A.5.15, A.5.18 |
| Stato più aperto all'avvio di una copia di un'app | `exposure.copiesStart` | A.5.15 |
| Chiusura automatica di ogni app in caso di falla critica | `exposure.autoClose` | A.8.16 |
| Stato più aperto di un'app (non ancora offerto) | `exposure.appState` | A.5.15 |
| Richiedi la passkey per sbloccare | `config.requirePasskey` | A.8.5 |
| Chiave di approvazione separata | `config.requireSeparateApprovalKey` | A.8.2 |
| Isolamento dei team | `config.teamIsolation` | A.5.15 |
| Contatto per la sicurezza | `notice.securityContact` | A.5.24 |

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Architettura](/it/docs/architecture)
- [Repository](/it/docs/repositories)
