---
title: "Rinnovo air-gapped e audit"
description: "Rinnova un certificato di delega senza accesso in uscita, rileva i certificati condivisi e configura l'email per i server on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: it
sourceHash: "a7904568d5665bf8"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Rinnovo air-gapped e audit

Un'installazione on-premise senza accesso HTTPS in uscita rinnova il proprio certificato di delega tramite un file firmato spostato a mano. Gli stessi controlli della catena permettono a Rediacc di accorgersi quando un certificato è stato condiviso.

## Rinnovare un certificato offline

1. Nella pagina admin on-premise, seleziona **Download renewal request**. Il file contiene la posizione locale nella catena ed è firmato dall'installazione.
2. Sposta il file su una macchina con accesso al portale, tramite USB o email cifrata.
3. Nel portale, su **/account/delegation-certs**, seleziona **Upload renewal request** e scegli il file.
4. Scarica il nuovo certificato e riportalo sul server on-premise.
5. Caricalo nella pagina admin on-premise.

L'upstream rifiuta una richiesta più vecchia di 7 giorni, firmata da una chiave diversa da quella del certificato attivo, oppure priva di un certificato attivo da rinnovare. Una richiesta rifiutata per mancata corrispondenza della catena è un fork rilevato (vedi sotto). Una richiesta rifiutata lascia in vigore il certificato attuale.

L'installazione continua a emettere licenze mentre il file è in transito. Quando il nuovo certificato viene caricato, l'installazione lo accetta se si collega a un punto noto del registro locale. Un certificato che è più avanti della catena locale, o che non concorda con essa, viene rifiutato con `chain-ahead` o `chain-fork`. Non serve alcun blocco delle scritture.

## Rilevamento dei fork

Condividere un certificato, o eseguire due server con lo stesso, fa divergere le loro catene. Al rinnovo l'upstream confronta la posizione riportata nella catena con il proprio registro. Una discrepanza viene rifiutata con `CHAIN_FORK_DETECTED` e la sequenza in cui le catene divergono. Il certificato rinnovato prosegue dalla catena legittima, quindi le macchine su una copia divergente rifiutano le nuove licenze.

## Audit periodico

Un server on-premise può verificare l'integrità della catena senza rinnovare. L'upstream risponde valida, oppure indica la prima sequenza in cui le catene differiscono. Per impostazione predefinita l'audit è settimanale, e si configura con l'indirizzo di audit dell'upstream nell'ambiente on-premise.

## Trasporto email

Un server on-premise invia le email dell'account (magic link, reimpostazioni della password, avvisi di sicurezza) con uno di due trasporti, scelto all'avvio con `EMAIL_TRANSPORT`.

| Trasporto | Impostazioni |
|---|---|
| `ses` (predefinito) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Funziona qualsiasi server SMTP, come Exchange, Postfix, SendGrid o Mailgun. Gli stessi template valgono per entrambi i trasporti.

## Correlati

- [Certificati di delega](/it/docs/license-chain-delegation)
- [Catena di licenze e delega](/it/docs/license-chain)
- [Installazione on-premise](/it/docs/on-premise)
