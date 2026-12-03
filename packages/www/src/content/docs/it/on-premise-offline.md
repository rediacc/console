---
title: "On-premise offline e CLI"
description: "Installa il server su una macchina air-gapped, e installa e aggiorna la CLI dal server on-premise."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: it
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# On-premise offline e CLI

Le macchine air-gapped si installano da un bundle firmato costruito altrove. Quando il server è in funzione, la CLI può essere installata da esso e configurata per aggiornarsi da esso. Per l'installazione standard, vedi [Installazione on-premise](/it/docs/on-premise).

## Installare su una macchina air-gapped

1. Su una macchina con accesso a internet, costruisci il bundle:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Il comando stampa l'impronta del firmatario. Portala sul lato air-gapped per una via diversa dal bundle.

2. Sposta il bundle sulla workstation che raggiunge la macchina, e avvia l'installazione:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   L'installazione verifica il bundle, non chiama nulla a monte e si ferma al passaggio delle licenze. Scrive un file di richiesta del certificato. Offline funziona solo `--tls byo`.

3. Su una macchina online e con l'accesso effettuato, genera il certificato:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Riesegui l'installazione del passaggio 2 con `--cert cert.json`.

Aggiorna allo stesso modo, con `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Installare la CLI dal server

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Lo script scarica la CLI dal server, legge dal server il canale di aggiornamento e scrive una configurazione predefinita che punta a esso. `rdc update` controlla poi il server. Non serve alcuna variabile per il canale.

Senza accesso a internet, imposta anche la posizione delle release in modo che gli aggiornamenti arrivino dal server e non dalla CDN pubblica:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Usare più server

Le configurazioni con nome tengono separati gli ambienti. Ognuna memorizza l'URL del proprio server account e il proprio token API, quindi cambiare configurazione cambia l'intero contesto.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variabili

| Variabile | Usata da | Scopo |
|---|---|---|
| `REDIACC_SERVER_URL` | Script di installazione | URL del server account |
| `REDIACC_RELEASES_URL` | Script di installazione, updater | Endpoint delle release. Predefinito: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Script di installazione | Sostituisce il canale di aggiornamento rilevato dal server |
| `REDIACC_ACCOUNT_SERVER` | CLI | Sostituisce il server account per tutti i comandi |
| `REDIACC_UPDATE_CHANNEL` | CLI | Sostituisce il canale per `rdc update` |

La CLI apprende dal server stesso la chiave pubblica di cifratura, la versione minima supportata della CLI e il canale di aggiornamento, quindi serve solo l'URL del server.

## Correlati

- [Installazione on-premise](/it/docs/on-premise)
- [Licenze on-premise](/it/docs/on-premise-licensing)
- [Canali di rilascio](/it/docs/release-channels)
