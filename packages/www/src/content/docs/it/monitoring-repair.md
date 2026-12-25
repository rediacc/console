---
title: "Monitoraggio: riparazione"
description: "Applica le correzioni sicure ai problemi di salute di macchine e repository, imposta una finestra di manutenzione e risolvi le collisioni delle sfide ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: it
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Monitoraggio: riparazione

`rdc machine health` si limita a riportare. `rdc machine repair` agisce sui problemi che hanno una correzione sicura, poi ricontrolla la macchina. Ogni correzione conferma prima che il problema esista ancora, quindi una seconda esecuzione non trova nulla da fare.

## Eseguire una riparazione

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Esegui con `--dry-run` per elencare cosa verrebbe eseguito.
2. Esegui senza per applicare le correzioni consentite per impostazione predefinita.
3. Leggi il ricontrollo finale. Il codice di uscita è `0` quando non resta nulla, `1` quando restano avvisi o voci riservate all'operatore, e `2` quando resta un problema di errore o critico oppure una correzione è fallita. La riparazione non termina mai con `3`.

Ogni azione viene scritta nel journal della macchina con il tag `rediacc-repair` ed elencata nell'array `actions` di `--output json`.

## Classi di correzione

| Classe | Comportamento |
|---|---|
| `auto-safe` | Viene eseguita per impostazione predefinita |
| `auto-with-backup` | Viene eseguita solo con `--with-backup`, dopo uno snapshot riuscito; uno snapshot fallito annulla la correzione |
| `operator-only` | Non viene mai eseguita. Il comando stampa cosa eseguire a mano |

Tutto ciò che elimina dati con nome o comporta una spesa è `operator-only`.

| Problema | Correzione |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, poi pulizia di container fermi, volumi orfani e immagini inutilizzate |
| `container.unhealthy`, `container.restart-loop` | Riavvia il container |
| Un servizio Rediacc esegue ancora una versione sostituita (il codice termina con `.binary.replaced`) | Riavvia i servizi del repository interessati (solo nella finestra di manutenzione) |
| `cert.expiry.near` | Riavvia il proxy così riprova il rinnovo |
| `acme.challenge.cname-shared` | Aggiunge un record ancora ACME (vedi sotto) |
| `repo.health.warning`, `repo.health.error` | Esegue il `repair()` del repository |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Stampati come comando da eseguire |

Un problema senza correzione, come errori SMART, temperatura, memoria o una verifica di backup fallita, viene solo riportato. La pulizia non tocca mai le home degli utenti dell'Hub.

## Finestra di manutenzione

Alcune correzioni vengono eseguite solo all'interno della finestra di manutenzione della macchina, scritta `HH:MM-HH:MM` in UTC (può attraversare la mezzanotte). Una macchina senza finestra non le esegue mai da sola.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` esegue a mano le correzioni riservate alla finestra.

## Riparazione di un repository

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Il comando esegue le funzioni `repair()` dichiarate da un Rediaccfile ([Servizi](/it/docs/services)), con le stesse classi. Un `repair()` senza dichiarazione è `operator-only` e viene eseguito solo dopo una richiesta di conferma oppure con `--yes`. Dopo l'esecuzione la salute viene ricontrollata, e il codice di uscita segue il livello finale: `0` ok o nessun controllo, `1` avviso, `2` errore o riparazione fallita.

## Collisioni delle sfide ACME

Un record DNS wildcard di tipo CNAME fa sì che ogni nome `_acme-challenge.<host>` lo segua, quindi i rinnovi dei certificati collidono. La correzione aggiunge un record TXT con il valore `rediacc-acme-anchor` a ciascun nome in collisione, usando il token Cloudflare del proxy, poi riavvia il proxy. Nessun record esistente viene mai modificato. Viene eseguita anche durante `rdc machine infra push`.

Per una delega voluta, come `_acme-challenge.mail.example.com` che punta a un'altra zona, indica il nome del certificato in `ACME_DELEGATED_NAMES` nel `config.env` del proxy. Un nome elencato non viene mai ancorato né segnalato. Senza un token Cloudflare utilizzabile, una delega lascia il problema `operator-only`. Quando il controllo non riesce a risolvere un nome, riporta `acme.challenge.unknown` come avviso.

## Correlati

- [Monitoraggio](/it/docs/monitoring)
- [Servizi](/it/docs/services)
- [Repository](/it/docs/repositories)
