---
title: "Instalare on-premise offline și CLI"
description: "Instalați serverul pe un sistem izolat de rețea și instalați și actualizați CLI-ul de pe serverul on-premise."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: ro
sourceHash: "80255c0fef27d0d8"
---

# Instalare on-premise offline și CLI

Sistemele izolate de rețea (air-gapped) se instalează dintr-un pachet semnat, construit în altă parte. După ce serverul rulează, CLI-ul poate fi instalat de pe el și configurat să se actualizeze de pe el. Pentru instalarea standard, consultați [Instalare on-premise](/ro/docs/on-premise).

## Instalarea pe un sistem izolat de rețea

1. Pe un sistem cu acces la internet, construiți pachetul:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Comanda afișează amprenta semnatarului. Transmiteți-o în partea izolată pe o altă cale decât pachetul.

2. Mutați pachetul pe stația de lucru care ajunge la sistem și porniți instalarea:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Instalarea verifică pachetul, nu contactează niciun serviciu extern și se oprește la pasul de licențiere. Scrie un fișier cu cererea de certificat. Doar `--tls byo` funcționează offline.

3. Pe un sistem conectat la internet și autentificat, emiteți certificatul:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Rulați din nou instalarea de la pasul 2, cu `--cert cert.json`.

Actualizarea se face la fel, cu `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Instalarea CLI-ului de pe server

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Scriptul descarcă CLI-ul de pe server, citește de pe server canalul de actualizare și scrie o configurație implicită care indică spre el. Apoi `rdc update` verifică serverul. Nu este necesară nicio variabilă de canal.

Fără acces la internet, setați și locația versiunilor, pentru ca actualizările să vină de pe server și nu din CDN-ul public:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Folosirea mai multor servere

Configurațiile cu nume țin mediile separate. Fiecare stochează propriul URL al serverului de conturi și propriul token API, așa că schimbarea configurației schimbă întregul context.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variabile

| Variabilă | Folosită de | Scop |
|---|---|---|
| `REDIACC_SERVER_URL` | Scriptul de instalare | URL-ul serverului de conturi |
| `REDIACC_RELEASES_URL` | Scriptul de instalare, programul de actualizare | Adresa versiunilor. Implicit: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Scriptul de instalare | Înlocuiește canalul de actualizare detectat de pe server |
| `REDIACC_ACCOUNT_SERVER` | CLI | Înlocuiește serverul de conturi pentru toate comenzile |
| `REDIACC_UPDATE_CHANNEL` | CLI | Înlocuiește canalul pentru `rdc update` |

CLI-ul află de la server cheia publică de criptare a serverului, versiunea minimă de CLI acceptată și canalul de actualizare, așa că este necesar doar URL-ul serverului.

## Pagini conexe

- [Instalare on-premise](/ro/docs/on-premise)
- [Licențiere on-premise](/ro/docs/on-premise-licensing)
- [Canale de lansare](/ro/docs/release-channels)
