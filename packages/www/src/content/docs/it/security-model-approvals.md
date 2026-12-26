---
title: "Modello di sicurezza: approvazioni, cambio della chiave e ripristino"
description: "I ruoli delle passkey, come vengono approvati i comandi pericolosi, cosa succede quando cambia la chiave dell'organizzazione e cosa è recuperabile."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: it
sourceHash: "96b3df9a9269fc57"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Modello di sicurezza: approvazioni, cambio della chiave e ripristino

Questa pagina tratta le passkey che sbloccano e approvano, le modalità di approvazione dei comandi pericolosi, il cambio della chiave e il ripristino. Il modello più ampio è in [Modello di sicurezza](/it/docs/security-model).

## Ruoli delle passkey

| Ruolo | Passkey | Scopo |
|---|---|---|
| Chiave di sblocco | Una passkey con PRF: una chiave di sicurezza, un telefono, iCloud Keychain, Google Password Manager, 1Password | Apre la configurazione |
| Chiave di approvazione | Qualsiasi passkey, Bitwarden compreso | Firma le approvazioni; non apre mai la configurazione |

Per impostazione predefinita una passkey svolge entrambi i compiti quando può sbloccare. Un membro o l'organizzazione può richiedere una chiave di approvazione separata. Ogni membro conserva il codice di ripristino e una seconda chiave di sblocco.

## Approvazioni

- **Safe mode (predefinita).** Un tocco per ogni comando pericoloso. Ogni approvazione firma esattamente quel comando ed è valida una sola volta.
- **Consenti a proprio rischio.** Lo abilita l'organizzazione (disattivato per impostazione predefinita). Un membro lo attiva per un periodo da 15 minuti a 8 ore, un banner resta visibile mentre è attivo e termina quando la configurazione si blocca.
- **Non coperti.** I repository grand e le eliminazioni di interi repository chiedono conferma anche mentre Consenti a proprio rischio è attivo, e Consenti a proprio rischio non copre i comandi che un'IA propone. L'IA ti chiede conferma prima di alcuni passaggi, e altri passaggi possono partire senza una domanda.
- **Routine pianificate.** Controlli di sicurezza, backup e controlli di salute applicano solo i tipi di correzione pre-approvati da un admin, sulle macchine e sui repository approvati. Qualsiasi altra cosa attende una persona.

## Cambio della chiave

Cambiare la chiave dell'organizzazione ha quattro effetti:

1. Ogni membro attuale di cui l'admin ha confrontato il codice riceve la nuova chiave.
2. Ogni configurazione e la sua cronologia vengono ricifrate con la nuova chiave.
3. Il segreto proprio del server viene sostituito.
4. Ai membri rimossi non arriva nulla.

Si confrontano due codici per telefono o di persona: l'admin scrive il codice di ogni membro, e ogni membro scrive il codice della cassaforte prima che la nuova chiave venga usata. Il server non mostra nessuno dei due. In alternativa, un'organizzazione può invitare di nuovo tutti i membri dopo un cambio di chiave.

## Cosa è recuperabile

![Percorsi di sblocco e ripristino](/img/security-unlock-recovery.svg)

| Situazione | Ripristino |
|---|---|
| Dispositivo perso | Sblocca con la seconda chiave di sblocco, poi aggiungi un sostituto |
| Chiavi di sblocco perse | Sblocca con il kit di ripristino, poi registra una nuova chiave di sblocco |
| Kit perso | Rigeneralo da una chiave di sblocco funzionante; la vecchia stampa smette di funzionare |
| Tutto perso | Un proprietario o admin riaggiunge il membro |
| L'ultimo titolare di chiavi perde tutto | Non recuperabile, ed è per questo che si chiedono una seconda chiave di sblocco e un secondo titolare di chiavi |
| Membro rimosso | Le sue chiavi e i suoi token vengono eliminati subito |

Il server rifiuta l'eliminazione di una chiave di sblocco, la rimozione di un membro o l'uscita di un membro che lascerebbe meno di due titolari di chiavi e nessun codice di ripristino.

## Correlati

- [Modello di sicurezza](/it/docs/security-model)
- [Avvisi di sicurezza](/it/docs/security-advisories#approvals)
- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
