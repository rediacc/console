---
title: Modello di sicurezza
description: Chi può vedere cosa nell'archivio di configurazione, come sono delimitate le chiavi, come vengono approvati i comandi pericolosi e cosa è recuperabile.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: it
sourceHash: "638ac64c9e89f4d0"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Modello di sicurezza

Questa pagina indica cosa protegge l'archivio di configurazione, quale chiave apre cosa, come vengono approvati i comandi pericolosi e cosa è recuperabile. Per la configurazione iniziale vedi [Archivio di configurazione](/it/docs/config-storage); per sessioni e token vedi [Sicurezza dell'account e API](/it/docs/account-security).

## La regola

Un'unica chiave dell'organizzazione cifra le configurazioni di ogni team. Il server conserva solo testo cifrato. Non possiede mai la chiave dell'organizzazione, il segreto di sblocco di un membro né la chiave privata di un membro, quindi non può decifrare una configurazione.

## Chi può vedere cosa

![Gerarchia delle chiavi](/img/security-key-hierarchy.svg)

![Chi può vedere il contenuto della configurazione](/img/security-who-can-see.svg)

| L'attaccante possiede | Vede il contenuto della configurazione | Perché |
|---|---|---|
| Solo una copia del database | No | Nessun dato della configurazione è memorizzato nel database |
| Il database e l'object storage | No | Gli strati propri del server non bastano senza la chiave di sblocco di un membro |
| Una compromissione completa del server | No | Sul server non c'è alcuna chiave dell'organizzazione, alcun segreto di sblocco né alcuna chiave privata |
| Il dispositivo di un membro rimosso | Ciò che aveva già scaricato | Il successivo cambio di chiave non gli dà nulla |
| Un URL di agente trapelato | Una configurazione, come quell'utente | Vedi [Modello di sicurezza: agenti e policy](/it/docs/security-model-agents) |

Il server vede comunque i metadati (id delle configurazioni, team, versioni, timestamp, dimensioni) e può rifiutare, ritardare o eliminare richieste. Ogni blob memorizzato è legato al proprio store, alla configurazione, al team e alla versione, quindi il server non può scambiarne o modificarne uno senza essere scoperto, e la CLI rifiuta una versione più vecchia di una che ha già visto.

## Ambito delle chiavi

![Ambito delle chiavi](/img/security-key-scope.svg)

- Un archivio di configurazione e una chiave dell'organizzazione per organizzazione. Ogni team è un controllo di accesso lato server, non una chiave separata.
- Ogni membro ha una chiave personale che dà accesso alla chiave dell'organizzazione, e ogni chiave di sblocco del membro (le passkey e il codice di ripristino) la apre.
- Ogni configurazione ha una propria chiave del contenuto, quindi un grant per una configurazione non ne apre nessun'altra.
- Un segreto di macchina registra una sola macchina headless e agisce come il membro che lo ha generato.

## Approvazioni e passkey

Ogni comando pericoloso richiede un tocco su una chiave di approvazione, e l'organizzazione può consentire eccezioni a tempo. Ruoli e modalità sono in [Modello di sicurezza: approvazioni, cambio della chiave e ripristino](/it/docs/security-model-approvals). Ogni membro conserva il codice di ripristino e una seconda chiave di sblocco.

## Policy

Una policy dell'organizzazione, ristretta da una policy del team, è il tetto di ciò che un agente può fare. È archiviata cifrata, quindi il server non può leggerla. La scrivono solo proprietari e admin (e gli admin del team per il proprio team), con 2FA, una sessione elevata e un'approvazione. Per i dettagli vedi [Modello di sicurezza: agenti e policy](/it/docs/security-model-agents#policy).

## Agenti e MCP remoto

Un URL MCP remoto porta la chiave di una sola configurazione e scade dopo 7 giorni per impostazione predefinita. Un URL trapelato agisce come quell'utente su quella sola configurazione finché non scade o viene revocato. Per i dettagli vedi [Modello di sicurezza: agenti e policy](/it/docs/security-model-agents#agents-and-remote-mcp).

## Cambio della chiave

Cambiare la chiave dell'organizzazione ricifra ogni configurazione, e i membri rimossi non ricevono nulla ([dettagli](/it/docs/security-model-approvals#key-change)).

## Cosa è recuperabile

Un dispositivo perso o chiavi di sblocco perse sono recuperabili tramite la seconda chiave di sblocco o il kit di ripristino. Un membro che perde tutto viene riaggiunto da un proprietario o admin. Se l'ultimo titolare di chiavi perde tutto, nulla è recuperabile. Vedi [ripristino](/it/docs/security-model-approvals#what-is-recoverable).

## Correlati

- [Modello di sicurezza: agenti e policy](/it/docs/security-model-agents)
- [Modello di sicurezza: approvazioni, cambio della chiave e ripristino](/it/docs/security-model-approvals)
- [Modello di sicurezza: console e browser](/it/docs/security-model-console)
- [Archivio di configurazione](/it/docs/config-storage)
- [Sicurezza dell'account e API](/it/docs/account-security)
