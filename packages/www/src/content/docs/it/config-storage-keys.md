---
title: Chiavi e ripristino dell'archivio di configurazione
description: Chiavi di sblocco, chiavi di approvazione, kit di ripristino, membri e cambio della chiave dell'organizzazione
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: it
sourceHash: "4b0fbbc67679a59f"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Chiavi e ripristino

Ogni membro apre la configurazione con le proprie chiavi di sblocco e approva i comandi pericolosi con una chiave di approvazione. Questa pagina tratta i tipi di chiave, il kit di ripristino, la gestione dei membri e il cambio della chiave dell'organizzazione. Per la configurazione iniziale, vedi [Archivio di configurazione](/it/docs/config-storage).

## Tipi di chiave

| Ruolo | Quali passkey | Cosa fa |
|---|---|---|
| **Chiave di sblocco** | Una passkey che produce un segreto PRF | Apre la configurazione |
| **Chiave di approvazione** | Qualsiasi passkey | Firma le approvazioni dei comandi pericolosi |
| **Codice di ripristino** | Codice `RC1-` del kit di ripristino | Apre la configurazione quando non si ha una chiave di sblocco a portata di mano |

Un'organizzazione può attivare **Richiedi chiavi di accesso** nella pagina Cassaforte. I membri sbloccano allora con una passkey, e il codice di ripristino è l'unica altra via. Le chiavi di sblocco si aggiungono e si rimuovono dalla pagina Cassaforte senza ricifrare nulla.

## Compatibilità delle passkey

| Provider | Chiave di sblocco | Chiave di approvazione |
|---|:---:|:---:|
| YubiKey e altre chiavi di sicurezza FIDO2 | Sì | Sì |
| iCloud Keychain (macOS 15+, iOS 18+) | Sì | Sì |
| Google Password Manager | Sì | Sì |
| 1Password, Dashlane | Sì | Sì |
| Estensione Bitwarden | No | Sì |
| Windows Hello | No | Sì |

Un desktop senza un autenticatore PRF locale può usare un telefono: il browser mostra un codice QR e il telefono approva la richiesta. Il PRF ibrido richiede iOS 18.4+ o un Android recente.

## Kit di ripristino

Ogni membro riceve un kit alla registrazione, con il nome dello store, l'email dell'account, il codice, un QR del codice e i passaggi di ripristino. Un controllo di salvataggio chiede gli ultimi 4 caratteri del codice o la scansione del suo QR prima di proseguire con la registrazione. L'uso del codice di ripristino avvisa ogni membro dello store, e il membro poi conserva il codice o lo sostituisce.

## Protezione contro il blocco

Il server rifiuta di eliminare una chiave di sblocco, rimuovere un membro o accettare l'uscita di un membro quando ne risulterebbero meno di due titolari di chiavi e nessun codice di ripristino. Né i segreti delle macchine né le concessioni degli agenti contano come titolari di chiavi. Se l'ultimo titolare perde tutte le chiavi di sblocco e il kit, lo store non può essere recuperato.

## Membri

Gestisci i membri nella pagina **Membri della cassaforte** del portale.

1. **Add.** Il nuovo membro crea una coppia di chiavi nel browser, e il browser sbloccato di un admin sigilla per lui la chiave dell'organizzazione.
2. **Verify.** Prima che la chiave venga condivisa, il membro legge il codice dal proprio schermo, per telefono o di persona, e l'admin lo scrive. Poi l'admin legge il codice della cassaforte e il membro lo scrive prima di aprire la chiave. Il portale mostra entrambi i codici nella pagina dei metodi di sblocco.
3. **Remove.** Le chiavi e i token del membro vengono eliminati subito. Richiede l'autenticazione a due fattori e una nuova autenticazione.

## Cambiare la chiave dell'organizzazione

Usa la pagina Cassaforte oppure esegui:

```bash
rdc vault rotate-key
```

- La nuova chiave va a ogni membro di cui l'admin ha scritto il codice. Ciascuno scrive al prossimo sblocco il codice della cassaforte letto dall'admin. Gli altri vengono invitati di nuovo.
- Un admin che sblocca con una passkey salva prima un nuovo kit di recupero. Quello vecchio vale fino al termine della modifica.
- Ogni configurazione, la sua cronologia e la sua policy vengono ricifrate.
- Ai membri rimossi non arriva nulla.
- Terminano anche i segreti delle macchine e le concessioni degli agenti, da emettere di nuovo.

Un'organizzazione può scegliere invece **Reinvita dopo il cambio di chiave**: la nuova chiave va solo all'admin, e ogni altro membro si unisce di nuovo tramite un invito.

## Correlati

- [Archivio di configurazione](/it/docs/config-storage)
- [Sicurezza](/it/docs/config-storage-security)
- [Modello di sicurezza](/it/docs/security-model)
