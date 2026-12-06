---
title: "Sicurezza dell'organizzazione"
description: "Mostra quali membri usano l'autenticazione a due fattori, la richiede a tutta l'organizzazione e ripristina un membro sospeso."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: it
sourceHash: "2f543883188c8ce5"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Sicurezza dell'organizzazione

La pagina Sicurezza org del portale imposta protezioni che valgono per tutti i membri di un'organizzazione. Questa pagina tratta lo stato a due fattori dei membri e l'obbligo a due fattori per l'intera organizzazione.

## Stato a due fattori dei membri

Proprietari e admin vedono una colonna 2FA nella pagina Team. Ogni membro mostra TOTP, Passkey o Nessuno, e il filtro Senza 2FA elenca solo i membri che non hanno né l'uno né l'altro. Un membro che non è proprietario né admin non vede la colonna, e la richiesta dei membri omette il campo.

Una passkey associata a una qualsiasi identità config del membro conta come secondo fattore, come un'app di autenticazione.

## Codici di backup

Dopo che la configurazione della 2FA ha mostrato i codici di backup, il pulsante Codici salvati registra che il membro li ha conservati. La conferma viene cancellata quando i codici vengono rigenerati. La riga I codici di backup sono salvati della checklist di sicurezza segue la conferma. Vedi [Sicurezza dell'account e API](/it/docs/account-security).

## Richiedere i due fattori

Un proprietario o un admin attiva Richiedi l'autenticazione a due fattori nella pagina Sicurezza org. La modifica richiede tre cose:

- Chi la esegue ha la 2FA attiva. Senza, la richiesta viene rifiutata.
- Una sessione elevata.
- Un periodo di tolleranza da 1 a 30 giorni, 14 per impostazione predefinita. Cambiare la tolleranza più tardi non sposta una scadenza già in corso.

L'attivazione fissa la scadenza al momento dell'attivazione più il periodo di tolleranza, e la pagina mostra quella data prima della conferma. Un'organizzazione che non ha mai toccato l'impostazione ha l'obbligo disattivato.

Ogni modifica scrive un evento `org.security.setting_changed` con il valore precedente e il nuovo.

## Tolleranza e sospensione

Ogni membro senza 2FA si trova in uno di tre stati:

| Stato | Significato |
|---|---|
| Conforme | Ha TOTP o una passkey, oppure è proprietario. |
| Tolleranza | Non ha né l'una né l'altra, e la scadenza non è passata. |
| Sospeso | Non ha né l'una né l'altra, e la scadenza è passata. |

Chi entra dopo l'attivazione dell'obbligo riceve l'intero periodo di tolleranza dal giorno dell'ingresso. I proprietari non vengono mai sospesi.

La sospensione vale solo per quell'organizzazione. Appartenenza, team e dati vengono conservati, e la stessa persona mantiene l'accesso completo nelle organizzazioni che non richiedono i due fattori. Un membro sospeso riceve `ORG_TWO_FACTOR_REQUIRED` a ogni richiesta verso l'organizzazione: pagine del portale, config, token API e concessioni agli agenti. Restano disponibili l'accesso, le impostazioni dell'account, la configurazione dei due fattori, l'elenco delle organizzazioni, il cambio di organizzazione e l'uscita dall'organizzazione.

Nel portale, un membro sospeso vede una schermata di configurazione con un link alle impostazioni dell'account. Nella CLI, il comando si ferma con una riga che indica l'organizzazione e l'URL di configurazione.

## Mail di promemoria

I membri senza 2FA ricevono una mail quando l'obbligo viene attivato e di nuovo 7, 3 e 1 giorni prima della scadenza. Con una tolleranza di 7 giorni o meno si saltano la mail all'attivazione e i promemoria che cadrebbero prima: la prima mail è quella della finestra in cui cade l'attivazione, cioè il promemoria a 7 giorni con una tolleranza da 4 a 7 giorni, quello a 3 giorni con 2 o 3 giorni e quello a 1 giorno con 1 giorno. Dopo la scadenza arriva un avviso di sospensione. Proprietari e admin ricevono alla scadenza un riepilogo con i membri sospesi. Ogni mail viene inviata una sola volta.

## Ripristinare l'accesso

Un membro sospeso attiva TOTP o aggiunge una passkey nelle impostazioni dell'account. L'accesso torna alla richiesta successiva, senza nuovo accesso. Token e concessioni agli agenti di quel membro funzionano di nuovo nello stesso momento.

Il proprietario di un'organizzazione che richiede i due fattori non può disattivare i propri. Prima va disattivato l'obbligo.

Disattivare l'obbligo cancella la scadenza.
