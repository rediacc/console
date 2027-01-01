---
title: "On-premise offline a CLI"
description: "Nainstalujte server na stroj v izolovaném prostředí a instalujte a aktualizujte CLI z on-premise serveru."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: cs
sourceHash: "80255c0fef27d0d8"
---

# On-premise offline a CLI

Stroje v izolovaném prostředí (air-gapped) se instalují z podepsaného balíčku sestaveného jinde. Když server běží, lze z něj nainstalovat CLI a nastavit, aby se z něj i aktualizovalo. Standardní instalaci popisuje stránka [Instalace on-premise](/cs/docs/on-premise).

## Instalace na stroj v izolovaném prostředí

1. Na stroji s přístupem k internetu sestavte balíček:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Příkaz vypíše otisk podepisovatele. Do izolovaného prostředí ho přeneste jinou cestou než balíček.

2. Přeneste balíček na pracovní stanici, ze které je stroj dostupný, a spusťte instalaci:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Instalace ověří balíček, nenavazuje žádné spojení ven a zastaví se u kroku licencování. Zapíše soubor se žádostí o certifikát. Offline funguje jen `--tls byo`.

3. Na stroji, který je online a přihlášený, vystavte certifikát:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Spusťte instalaci z kroku 2 znovu s `--cert cert.json`.

Stejným způsobem server aktualizujte pomocí `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Instalace CLI ze serveru

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skript stáhne CLI ze serveru, přečte ze serveru aktualizační kanál a zapíše výchozí konfiguraci, která na něj ukazuje. `rdc update` pak hledá aktualizace na tomto serveru. Proměnná kanálu není potřeba.

Bez přístupu k internetu nastavte také umístění vydání, aby aktualizace přicházely ze serveru, a ne z veřejné CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Použití více serverů

Pojmenované konfigurace oddělují jednotlivá prostředí. Každá ukládá vlastní URL serveru účtů a API token, takže přepnutím konfigurace přepnete celý kontext.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Proměnné

| Proměnná | Používá ji | Účel |
|---|---|---|
| `REDIACC_SERVER_URL` | Instalační skript | URL serveru účtů |
| `REDIACC_RELEASES_URL` | Instalační skript, aktualizátor | Endpoint vydání. Výchozí: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Instalační skript | Přepíše aktualizační kanál zjištěný ze serveru |
| `REDIACC_ACCOUNT_SERVER` | CLI | Přepíše server účtů pro všechny příkazy |
| `REDIACC_UPDATE_CHANNEL` | CLI | Přepíše kanál pro `rdc update` |

CLI se veřejný šifrovací klíč serveru, minimální podporovanou verzi CLI a aktualizační kanál dozví přímo od serveru, takže stačí URL serveru.

## Související

- [Instalace on-premise](/cs/docs/on-premise)
- [Licencování on-premise](/cs/docs/on-premise-licensing)
- [Kanály vydání](/cs/docs/release-channels)
