---
title: "Instalace on-premise"
description: "Jedním příkazem nainstalujte server účtů Rediacc na stroj, který má provozovatel pod kontrolou, a udržujte ho aktualizovaný."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: cs
sourceHash: "1dd0a3795414c4d9"
---

# Instalace on-premise

Rediacc umí provozovat server účtů, webový portál a distribuci CLI na infrastruktuře, kterou má zákazník pod kontrolou. `rdc server install` zajistí celou práci na stroji dostupném přes SSH: kontroly stroje, nastavení agenta Rediacc, DNS, TLS, generování klíčů, licencování, spuštění a účet vlastníka. Je potřeba registrovaný účet (`rdc auth login`). Server si pak sám spravuje licence v mezích tarifu.

Každá hodnota má svůj přepínač. V terminálu se příkaz na chybějící hodnotu zeptá. S `--yes` se neptá na nic a při chybějící hodnotě skončí odmítnutím. Každý krok se zaznamenává, takže opakované spuštění přeskočí, co už je hotové.

## Instalace

Stroj už musí existovat: server v datovém centru nebo zařízení v místní síti. Cloudové virtuální stroje se nejprve vytvoří pomocí `rdc machine provision`.

1. Nainstalujte na nakonfigurovaný stroj, nebo zaregistrujte nový podle adresy:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` a `--name` nastavují port SSH a název, pod kterým je stroj zaregistrovaný.

2. Vytvořte DNS záznamy, které instalace vypíše. Uvede záznamy A a AAAA pro doménu serveru a doménu jeho úložiště záloh (`--store-domain`) a počká, až se obě přeloží. Do žádné zóny se nic nezapisuje. `--no-dns-wait` záznamy vypíše a pokračuje, což se hodí pro jméno v místní síti.

3. Vyberte metodu TLS volbou `--tls`:

   | Metoda | Vyžaduje |
   |---|---|
   | `letsencrypt` | Port 443 dostupný z internetu. Let's Encrypt dostane adresu z `--cert-email`, ale upozornění na konec platnosti neposílá. |
   | `cloudflare` | `--cf-token` pro ověření DNS-01 |
   | `byo` | `--tls-cert` a `--tls-key` pro certifikát PEM pokrývající obě domény. `--tls-ca` určuje CA použitou při kontrole stavu. |

4. Uložte balíček pro obnovu. V terminálu ho instalace na konci jednou vypíše: podpisové klíče a přihlašovací údaje k objektovému úložišti. Nikdy se nezapisuje do logu a nikdy není součástí `--output json`. Kdykoli ho můžete zapsat znovu:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` zapíše soubor s oprávněními jen pro vlastníka. Bez něj jde balíček na standardní výstup. `--bws-project <id>` navíc zkopíruje klíče do projektu Bitwarden Secrets Manager. Bez něj klíče opustí stroj jen v balíčku pro obnovu.

Výchozí obraz serveru je `ghcr.io/rediacc/server:latest`. `--image` vybere jiný obraz, `--image-file` přenese tar z `docker save` a `--local-image` uloží obraz `--image` z místní instalace Docker a přenese ho. Poslední dvě volby nevyžadují přístup stroje k registru obrazů.

## Kontrola stavu

```bash
rdc server status accounts.example.com
```

Výpis ukazuje stav serveru, úroveň, certifikát a obraz. `--machine` a `--repo` určují cíl, když zařízení nemá pro doménu záznam o instalaci.

## Přístupové klíče a úložiště konfigurací


[Úložiště konfigurací](/cs/docs/config-storage) vyžaduje přístupové klíče a prohlížeč váže přístupový klíč na doménu portálu. Server bere obě hodnoty ze své veřejné adresy, takže instalace s `--domain` žádné další nastavení nepotřebuje. Přepsat je lze dvěma proměnnými v souboru `secrets.env` na serveru:

| Proměnná | Hodnota |
|---|---|
| `WEBAUTHN_ORIGIN` | Adresa, na které lidé portál otevírají, například `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Doména, na kterou jsou přístupové klíče vázány: hostitel této adresy nebo jeho nadřazená doména |

S přepsanou hodnotou, která nemůže fungovat, se server nespustí a log uvede, kterou hodnotu opravit. Na IP adrese nebo přes nešifrované HTTP prohlížeče přístupové klíče nenabízejí. Server pak běží bez úložiště konfigurací a do logu zapíše proč.

Po pozdější změně domény nelze stávající přístupové klíče použít. Členové se do úložiště konfigurací znovu přihlásí svou obnovovací sadou a přidají nový přístupový klíč.

## Aktualizace

| Součást | Příkaz |
|---|---|
| CLI | `rdc update` |
| Agent Rediacc na stroji | `rdc machine setup <machine>` |
| Obraz serveru a šablona | `rdc server upgrade <domain>` |

`rdc server upgrade` vytvoří fork repozitáře jako bod pro návrat, umístí nový obraz, znovu použije šablonu, pokud je vestavěná verze novější, a server restartuje. Stejně jako instalace přijímá `--image`, `--image-file` a `--local-image`.

## Vzdálený MCP endpoint


Server také hostuje [vzdálený MCP endpoint](/cs/docs/ai-agents-mcp-remote) pod cestou `/mcp`, takže se agent připojuje k `/mcp/g/<grantId>` na vlastní doméně serveru místo na adresu `mcp.<region>.rediacc.cloud`. Běží zde stejný obslužný kód jako v cloudu, nad vlastní databází serveru a se stejnými limity: 60 volání za minutu a 5 souběžných volání na jedno oprávnění.

Volání nástrojů běží na démonu, kterého má organizace pod kontrolou a který se spouští příkazem `rdc serve --mode daemon`. `REDIACC_TOKEN` přitom obsahuje token s oprávněními `proxy:exec` a `audit:write`, který vytvořil vlastník nebo správce (viz [Proxy a vykonavatel](/cs/docs/proxy-and-executor)). Server se k němu dostane přes své nastavení `EXECUTOR_URL`, nebo přes URL vykonavatele uloženou u organizace, když jedna instalace obsluhuje více organizací. URL musí být HTTPS, nebo HTTP jen na adresu loopbacku, a uložený certifikát CA pevně určuje certifikát démona. Organizace bez použitelného démona dostane `EXECUTOR_NOT_MAPPED` nebo `EXECUTOR_ENDPOINT_REFUSED` místo démona jiné organizace. Licence, kterou příkaz potřebuje, se vystaví na jméno osoby, která příkaz zavolala.

Rozdíly oproti cloudu:

- Provoz neprochází přes Cloudflare. Tajné údaje, které cloud uchovává jako Worker secrets, jsou na hostiteli serveru v proměnných prostředí nebo v konfiguraci, takže hranici Worker secrets nahrazuje přístup k tomuto hostiteli.
- Dva klíče pro podepisování požadavků jsou pro každý proces náhodné. O přihlášení nebo potvrzení rozpracované během restartu budete požádáni znovu.
- Klienti OAuth, kteří se registrují přes dokument s metadaty, potřebují, aby ho server stáhl, takže hostitel bez přístupu k internetu je zaregistrovat nemůže. Bearer token agenta funguje i tak.

## Související

- [Licencování on-premise](/cs/docs/on-premise-licensing): delegační certifikáty a prodloužení
- [On-premise offline a CLI](/cs/docs/on-premise-offline): instalace v izolovaném prostředí a CLI ze serveru
- [Řetězec licencí a delegace](/cs/docs/license-chain)
- [Kanály vydání](/cs/docs/release-channels)
