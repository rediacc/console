---
title: "Egen drift: offline och CLI"
description: "Installera servern på en isolerad maskin, och installera och uppdatera CLI:t från den egna servern."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: sv
sourceHash: "80255c0fef27d0d8"
---

# Egen drift: offline och CLI

Isolerade maskiner installeras från ett signerat paket som byggs på en annan plats. När servern körs kan CLI:t installeras från den och ställas in att uppdateras från den. För standardinstallationen, se [Installation i egen drift](/sv/docs/on-premise).

## Installera på en isolerad maskin

1. Bygg paketet på en maskin med internetåtkomst:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Kommandot skriver ut signerarens fingeravtryck. För över det till den isolerade sidan på en annan väg än paketet.

2. Flytta paketet till arbetsstationen som når maskinen och starta installationen:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Installationen verifierar paketet, anropar ingenting utåt och stannar vid licensieringssteget. Den skriver en fil med en certifikatbegäran. Bara `--tls byo` fungerar offline.

3. Utfärda certifikatet på en maskin som är online och inloggad:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Kör om installationen från steg 2 med `--cert cert.json`.

Uppgradera på samma sätt, med `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Installera CLI:t från servern

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skriptet laddar ned CLI:t från servern, läser uppdateringskanalen från servern och skriver en standardkonfiguration som pekar på den. `rdc update` kontrollerar sedan mot servern. Ingen kanalvariabel behövs.

Utan internetåtkomst ska du också ange var utgåvorna finns, så att uppdateringarna kommer från servern och inte från den publika CDN:en:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Använd flera servrar

Namngivna konfigurationer håller miljöerna åtskilda. Var och en sparar sin egen URL till kontoservern och sin API-token, så att byta konfiguration byter hela sammanhanget.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variabler

| Variabel | Används av | Syfte |
|---|---|---|
| `REDIACC_SERVER_URL` | Installationsskriptet | Kontoserverns URL |
| `REDIACC_RELEASES_URL` | Installationsskriptet, uppdateraren | Slutpunkt för utgåvor. Standard: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Installationsskriptet | Åsidosätter uppdateringskanalen som läses av från servern |
| `REDIACC_ACCOUNT_SERVER` | CLI:t | Åsidosätter kontoservern för alla kommandon |
| `REDIACC_UPDATE_CHANNEL` | CLI:t | Åsidosätter kanalen för `rdc update` |

CLI:t får serverns publika krypteringsnyckel, lägsta stödda version av CLI:t och uppdateringskanalen från servern själv, så bara serverns URL behövs.

## Relaterat

- [Installation i egen drift](/sv/docs/on-premise)
- [Licensiering i egen drift](/sv/docs/on-premise-licensing)
- [Utgivningskanaler](/sv/docs/release-channels)
