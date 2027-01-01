---
title: "On-premise offline og CLI"
description: "Installer serveren på en maskine uden netadgang (air-gapped), og installer og opdater CLI'en fra din on-premise-server."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: da
sourceHash: "80255c0fef27d0d8"
---

# On-premise offline og CLI

Maskiner uden netadgang (air-gapped) installeres fra en signeret pakke, der er bygget et andet sted. Når serveren kører, kan CLI'en installeres fra den og sættes til at opdatere fra den. Se [On-premise-installation](/da/docs/on-premise) om standardinstallationen.

## Installer på en maskine uden netadgang

1. Byg pakken på en maskine med internetadgang:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Kommandoen udskriver underskriverens fingeraftryk. Bring det over til den isolerede side ad en anden vej end pakken.

2. Flyt pakken til den arbejdsstation, der kan nå maskinen, og start installationen:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Installationen verificerer pakken, kontakter ingen eksterne tjenester og stopper ved licenstrinnet. Den skriver en fil med en certifikatanmodning. Kun `--tls byo` virker offline.

3. Udsted certifikatet på en maskine, der er online og logget ind:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Kør installationen fra trin 2 igen med `--cert cert.json`.

Opgrader på samme måde med `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Installer CLI'en fra serveren

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Scriptet henter CLI'en fra serveren, læser opdateringskanalen fra serveren og skriver en standardkonfiguration, der peger på den. `rdc update` søger derefter efter opdateringer på serveren. Der kræves ingen variabel for kanalen.

Uden internetadgang skal du også angive placeringen af udgivelserne, så opdateringer hentes fra serveren og ikke fra det offentlige CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Brug flere servere

Navngivne konfigurationer holder miljøerne adskilt. Hver af dem gemmer sin egen URL til kontoserveren og sit eget API-token, så når du skifter konfiguration, skifter du hele konteksten.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variabler

| Variabel | Bruges af | Formål |
|---|---|---|
| `REDIACC_SERVER_URL` | Installationsscriptet | URL til kontoserveren |
| `REDIACC_RELEASES_URL` | Installationsscriptet, opdateringsprogrammet | Endepunkt for udgivelser. Standard: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Installationsscriptet | Tilsidesæt den opdateringskanal, der er hentet fra serveren |
| `REDIACC_ACCOUNT_SERVER` | CLI'en | Tilsidesæt kontoserveren for alle kommandoer |
| `REDIACC_UPDATE_CHANNEL` | CLI'en | Tilsidesæt kanalen for `rdc update` |

CLI'en får serverens offentlige krypteringsnøgle, den ældste understøttede CLI-version og opdateringskanalen fra serveren selv, så kun serverens URL er nødvendig.

## Relateret

- [On-premise-installation](/da/docs/on-premise)
- [Licenser til on-premise](/da/docs/on-premise-licensing)
- [Udgivelseskanaler](/da/docs/release-channels)
