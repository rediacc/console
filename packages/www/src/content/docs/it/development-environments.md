---
title: Ambienti di sviluppo pronti in pochi secondi
description: Crea il fork di un repository di produzione in un ambiente di sviluppo isolato e usa e getta in pochi secondi, con gli stessi dati e servizi.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: it
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Ambienti di sviluppo pronti in pochi secondi

Gli ambienti di staging si allontanano dalla produzione a causa di modifiche manuali, versioni non allineate e dati obsoleti. Un [fork](/it/docs/repositories) lo evita: è una copia di un repository che condivide con l'originale i dati non modificati, quindi l'ambiente parte in pochi secondi dai dati reali e dalle definizioni reali dei servizi, e non occupa quasi spazio su disco finché non diverge.

> Questa pagina descrive un caso d'uso, non un caso di studio di un cliente.

## Cosa offre un fork a chi sviluppa

- **Parità con la produzione.** Il fork contiene i file, i database e le definizioni compose del genitore al momento del fork.
- **Velocità.** Il fork richiede circa lo stesso tempo per un repository da 1 GB e per uno da 100 GB. `--up` monta e avvia i servizi nello stesso passaggio.
- **Isolamento.** Il fork ha un proprio daemon Docker e propri indirizzi privati. Lavorarci non può toccare il genitore.
- **Costo ridotto.** Ogni blocco condiviso viene memorizzato una sola volta, quindi occupano spazio solo le modifiche.
- **Credenziali al sicuro.** Nei fork non vengono copiati i [segreti del repository](/it/docs/repositories-secrets), quindi una copia di sviluppo non può agire come l'identità di produzione verso servizi esterni.

Le credenziali scritte in file all'interno del repository vengono copiate insieme ai dati. Vedi [Cosa Rediacc non isola](/it/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Creare e scartare un ambiente

1. Crea il fork del repository e avvialo:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Leggi le route del proxy nell'output, oppure esegui `rdc machine status server-1 --containers`. Le route dei fork stanno sotto il sottodominio del genitore, per esempio `api-fork-feature-x.my-app.server-1.example.com`.
3. Lavora nel fork. `rdc repo diff my-app:feature-x` mostra quali file sono cambiati.
4. Rimuovilo quando hai finito:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Gli stessi comandi funzionano da uno script o da un job CI, perché `rdc` è uno strumento a riga di comando. Aggiungi `--no-wait` a `--up` quando il passaggio successivo non richiede che i servizi siano pronti.

## Conservare uno stato che vale la pena tenere

Un fork che si rivela utile può essere congelato in un commit con nome ed essere ripristinato più avanti. Vedi [Branching in stile Git](/it/docs/repo-branching).

## Correlati

- [Repository](/it/docs/repositories)
- [Branching in stile Git](/it/docs/repo-branching)
- [rdc repo diff](/it/docs/repo-diff)
- [Ripristino con viaggio nel tempo](/it/docs/time-travel-recovery)
- [Aggiornamenti senza rischi](/it/docs/risk-free-upgrades)
