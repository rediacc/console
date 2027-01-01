---
title: "Conformità SOC 2"
description: "Come il registro di audit, il flusso di modifica e i controlli di accesso di Rediacc supportano le prove per i Trust Services Criteria SOC 2."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: it
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2 è un framework di attestazione dell'AICPA. Un revisore verifica se i controlli di un'organizzazione funzionano rispetto a cinque Trust Services Criteria: sicurezza, disponibilità, integrità dell'elaborazione, riservatezza e privacy. Riferimento: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc non possiede un report SOC 2 per gli strumenti self-hosted e non può rendere conforme un'organizzazione. Fornisce controlli tecnici e prove che un revisore può campionare.

## Corrispondenza con i criteri

| Criterio | Funzionalità di Rediacc |
|----------|--------------------|
| Sicurezza (CC6) | Cifratura a riposo per repository, accesso alle macchine con chiavi SSH, un daemon Docker e una rete per repository. Le credenziali sono conservate nella configurazione del cliente. |
| Disponibilità (A1) | Backup cifrati con `rdc repo push` e `rdc repo pull`, e fork per il rollback. Vedi [Destinazioni di backup](/it/docs/backup-destinations). |
| Integrità dell'elaborazione (PI1) | Gli hook `up` e `down` del Rediaccfile rendono ripetibili le distribuzioni. `rdc repo admin validate` controlla l'integrità del repository. |
| Riservatezza (C1) | Cifratura e isolamento per repository. L'archivio di configurazione è cifrato sul client, e il server conserva solo testo cifrato. |
| Privacy (P1-P8) | Ogni dato dei repository resta sulle macchine del cliente, tranne i backup ospitati, che sono cifrati, e ciò che leggono [il servizio di comandi ospitato](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e la chat IA. Le credenziali di cifratura sono conservate nella configurazione del cliente. |

## Traccia di audit

Il registro di audit registra:

- **Autenticazione.** Accesso, uscita, cambi di password, cambi dell'autenticazione a due fattori e revoca delle sessioni.
- **Autorizzazione.** Creazione e revoca dei token API, cambi di ruolo e appartenenza ai team.
- **Configurazione.** Push e pull dell'archivio di configurazione, gestione dei membri e accessi falliti.
- **Licenze.** Emissione delle licenze e modifiche degli abbonamenti.
- **Operazioni sulle macchine.** Creazione, avvio, arresto ed eliminazione dei repository, fork, push e pull dei backup, sincronizzazione dei file e sessioni di terminale.

Gli admin dell'organizzazione filtrano per tipo e data nella pagina delle attività del portale ed esportano JSON per i propri strumenti. Vedi [Sicurezza dell'account](/it/docs/account-security).

## Gestione delle modifiche

Un fork offre un percorso di modifica verificabile a partire dallo stato di produzione.

1. Crea il fork del repository di produzione con `rdc repo fork`.
2. Applica e testa la modifica sul fork.
3. Promuovi il fork con `rdc repo promote`.

Le operazioni sulle macchine sono registrate nel registro di audit con un timestamp e l'identità di chi le ha eseguite. Approvazione e revisione sono il processo proprio dell'organizzazione, perché il registro mostra cosa è stato fatto e non se sia stato approvato.

## Controllo degli accessi

- **Macchine.** Autenticazione con chiavi SSH.
- **Token API.** Permessi con ambito e vincolo all'IP facoltativo. Un token viene revocato quando un membro lascia il team.
- **Repository.** L'accesso a un repository non concede l'accesso a un altro sulla stessa macchina.
- **Archivio di configurazione.** Token a rotazione e revoca immediata dei membri. Vedi [Archivio di configurazione](/it/docs/config-storage).

## Impostazioni di sicurezza dell'organizzazione

Proprietari e amministratori impostano questi controlli per l'intera organizzazione nella pagina Sicurezza org del portale. L'esportazione per la conformità di quella pagina elenca ogni impostazione con il valore attuale, il valore a ciascun livello di sicurezza e i criteri qui sotto, così un auditor può confrontare un campione dell'esportazione con questa tabella. Vedi [Sicurezza dell'organizzazione](/it/docs/organization-security).

| Impostazione | Chiave di esportazione | Criteri SOC 2 |
|---|---|---|
| Richiedi l'autenticazione a due fattori | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Periodo di tolleranza per i due fattori (giorni) | `identity.twoFactorGraceDays` | CC6.1 |
| Timeout di inattività della sessione (minuti) | `session.idleMinutes` | CC6.1 |
| Durata della sessione (ore) | `session.absoluteHours` | CC6.1 |
| Durata massima dei token API (giorni) | `token.apiMaxDays` | CC6.1, CC6.2 |
| I token API devono scadere | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Durata massima delle autorizzazioni degli agenti (giorni) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Le IA collegate non possono chiedere di eliminare originali | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Durata massima della finestra non presidiata (ore) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Email di sicurezza obbligatorie | `notice.mandatorySecurityMails` | CC7.2 |
| Domini di invito | `membership.inviteDomains` | CC6.2 |
| Blocco per inattività dell'archivio, massimo (minuti) | `config.maxIdleLockMinutes` | CC6.1 |
| Finestra di approvazione, massimo (minuti) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Consenti a proprio rischio | `config.dangerousAllow` | CC6.3, CC8.1 |
| Reinvita dopo un cambio di chiave | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Livello minimo di verifica aggiuntiva | `config.stepupMinimum` | CC6.1 |
| Modalità IA disattivate | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Validità del pass SSH (giorni) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Rilevamento del repository da parte di un'altra organizzazione | `repository.takeover` | CC6.2, CC6.3 |
| Stato più aperto all'avvio di una copia di un'app | `exposure.copiesStart` | CC6.1, CC6.6 |
| Chiusura automatica di ogni app in caso di falla critica | `exposure.autoClose` | CC6.6, CC7.3 |
| Stato più aperto di un'app (non ancora offerto) | `exposure.appState` | CC6.6 |
| Richiedi la passkey per sbloccare | `config.requirePasskey` | CC6.1 |
| Chiave di approvazione separata | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Isolamento dei team | `config.teamIsolation` | CC6.1, CC6.3 |
| Contatto per la sicurezza | `notice.securityContact` | CC7.3 |

## Correlati

- [Panoramica della conformità](/it/docs/legal-overview)
- [Modello di sicurezza](/it/docs/security-model)
- [Repository](/it/docs/repositories)
