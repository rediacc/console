---
title: "Modello di sicurezza: approvazioni, cambio della chiave e ripristino"
description: "Perché alcuni comandi chiedono un tocco sulla passkey, come consentirli per un massimo di 8 ore, cosa fa un cambio di chiave e cosa è recuperabile."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: it
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modello di sicurezza: approvazioni, cambio della chiave e ripristino

Questa pagina tratta le passkey che sbloccano e approvano, le modalità di approvazione dei comandi pericolosi, il cambio della chiave e il ripristino. Il modello più ampio è in [Modello di sicurezza](/it/docs/security-model).

## Ruoli delle passkey

| Ruolo | Passkey | Scopo |
|---|---|---|
| Chiave di sblocco | Una passkey con PRF: una chiave di sicurezza, un telefono, iCloud Keychain, Google Password Manager, 1Password | Apre la configurazione |
| Chiave di approvazione | Qualsiasi passkey, Bitwarden compreso | Firma le approvazioni; non apre mai la configurazione |

Per impostazione predefinita una passkey svolge entrambi i compiti quando può sbloccare. Un membro o l'organizzazione può richiedere una chiave di approvazione separata. Ogni membro conserva il codice di ripristino. È consigliata una chiave di approvazione separata su un altro dispositivo.

## Approvazioni

- **Safe mode (predefinita).** Un tocco per ogni comando pericoloso. Ogni approvazione firma esattamente quel comando ed è valida una sola volta.
- **Consenti a proprio rischio.** Lo abilita l'organizzazione (disattivato per impostazione predefinita). Un membro lo attiva per un periodo da 15 minuti a 8 ore. In quel tempo i comandi pericolosi vengono eseguiti senza tocco, a parte le eccezioni qui sotto. Un banner resta visibile mentre è attivo e termina quando la configurazione si blocca.
- **Non coperti.** I repository grand e le eliminazioni di interi repository chiedono conferma anche mentre Consenti a proprio rischio è attivo, e Consenti a proprio rischio non copre i comandi che un'IA propone. L'IA ti chiede conferma prima di alcuni passaggi, e altri passaggi possono partire senza una domanda.
- **Routine pianificate.** Controlli di sicurezza, backup e controlli di salute applicano solo i tipi di correzione pre-approvati da un admin, sulle macchine e sui repository approvati. Qualsiasi altra cosa attende una persona.

## Quali comandi chiedono una passkey

Nella console web, questi comandi chiedono una passkey. Tutti gli altri vengono eseguiti senza. Un'anteprima (`--dry-run`, o un comando che mostra solo un'anteprima finché non viene indicato `--apply`) non modifica nulla e non richiede alcuna passkey.

| Area | Comandi |
|---|---|
| Repository | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Backup | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Macchine | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Cluster e datastore | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Configurazione e cassaforte | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Altro | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Alcuni comandi la chiedono solo in certi casi:

- **Su un repository originale, non su una copia:** `repo merge` e `repo pull`.
- **Con un'opzione che acquista una macchina:** `repo push --provision` e `repo migrate --provision`.
- **Con un'opzione che elimina dati:** `ops up --discard-snapshots` e `ops up --discard-disks`.
- **Con un'opzione che permette a un comando sulla macchina di fare di più:** `machine repair --with-backup`, `machine repair --window-override` e `machine restart-services --include-docker`.
- **Con una password per il primo accesso a una macchina:** `machine add --password`.

L'elenco dice come si conferma un comando, e non che ogni comando possa essere eseguito nella console web.

### rdc in un terminale

Un'organizzazione può far sì che `rdc` chieda una passkey anche in un terminale. L'interruttore è **Richiedi una chiave di accesso nel terminale**, nella pagina Sicurezza org. Nelle organizzazioni create dalla versione 5.0.0 in poi è attivo fin dall'inizio, in quelle precedenti è inizialmente disattivato. Un proprietario o admin lo attiva dopo aver confermato la propria identità e lo disattiva con una passkey.

Mentre l'interruttore è attivo:

- `rdc` chiede una passkey per gli stessi comandi della console web, e anche quando un comando mostra un segreto (`--reveal`) o collega una configurazione con un segreto macchina (`vault enable --machine-secret`).
- `rdc` stampa un link e un codice di corrispondenza. Apri il link in un browser o su un telefono, confronta il codice e conferma con una passkey. Poi il comando prosegue.
- La chiede solo una configurazione che viene dalla cassaforte. Una configurazione che è soltanto un file su un computer non la chiede mai.
- Uno script, una pianificazione e un computer collegato con un segreto macchina non possono eseguire questi comandi, perché non c'è nessuno che possa rispondere. `rdc` si ferma subito con un errore. L'unico modo per consentirli è disattivare l'interruttore per l'intera organizzazione.
- Una persona senza passkey riceve subito un errore. Aggiunge una passkey nella pagina Cassaforte ed esegue di nuovo il comando. Chi è l'unico proprietario dell'organizzazione e non ha una passkey fa prima la stessa cosa, anche per disattivare l'interruttore.

L'interruttore protegge dagli errori. Non ferma chi ha un dispositivo rubato: le versioni di `rdc` precedenti alla 5.0.0 non chiedono nulla, e un rdc manomesso può omettere la richiesta. Proteggi i dispositivi con la cifratura del disco e il blocco dello schermo, e rimuovi subito un dispositivo perso.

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
| Chiave di sblocco persa, chiave di approvazione separata a disposizione | Sblocca con il kit di ripristino, rimuovi la chiave persa con la chiave di approvazione, poi aggiungi una nuova chiave di sblocco |
| Chiave di sblocco persa, nessuna chiave di approvazione | Sblocca con il kit di ripristino e segnala la chiave come persa nella pagina **Slot delle chiavi**. Si può rimuovere dopo 3-7 giorni, poi aggiungi una nuova chiave di sblocco |
| Kit perso | Rigeneralo da una chiave di sblocco funzionante; la vecchia stampa smette di funzionare |
| Tutto perso | Un proprietario o admin riaggiunge il membro |
| L'ultimo titolare di chiavi perde tutto | Non recuperabile, ed è per questo che si chiedono il kit di ripristino e un secondo titolare di chiavi |
| Membro rimosso | Le sue chiavi e i suoi token vengono eliminati subito |

Il server rifiuta l'eliminazione di una chiave di sblocco, la rimozione di un membro o l'uscita di un membro che lascerebbe meno di due titolari di chiavi e nessun codice di ripristino.

## Correlati

- [Modello di sicurezza](/it/docs/security-model)
- [Avvisi di sicurezza](/it/docs/security-advisories#approvals)
- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
