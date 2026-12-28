---
title: "Installation i egen drift"
description: "Installera Rediaccs kontoserver med ett enda kommando på en maskin som du själv råder över, och håll den uppdaterad."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: sv
sourceHash: "1dd0a3795414c4d9"
---

# Installation i egen drift

Rediacc kan köra kontoservern, webbportalen och distributionen av CLI:t på infrastruktur som kunden råder över. `rdc server install` sköter hela jobbet på en maskin som nås över SSH: kontroller av maskinen, konfigurering av Rediacc-agenten, DNS, TLS, generering av nycklar, licensiering, start och ägarkontot. Ett registrerat konto krävs (`rdc auth login`). Servern hanterar sedan sina egna licenser inom planens gränser.

Varje värde har en flagga. I en terminal frågar kommandot efter värden som saknas. Med `--yes` ställs inga frågor, och ett värde som saknas gör att kommandot nekas. Varje steg registreras, så en omkörning hoppar över det som redan är gjort.

## Installera

Maskinen måste redan finnas: en server i ett datacenter eller en enhet i det lokala nätet. Virtuella maskiner i molnet skapas först med `rdc machine provision`.

1. Installera på en konfigurerad maskin, eller registrera en ny med dess adress:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` och `--name` anger SSH-porten och det registrerade maskinnamnet.

2. Skapa de DNS-poster som installationen skriver ut. Den listar A- och AAAA-posterna för serverns domän och domänen för dess lager för säkerhetskopior (`--store-domain`) och väntar tills båda går att slå upp. Ingen post skrivs till någon zon. `--no-dns-wait` skriver ut dem och fortsätter, vilket passar ett namn i det lokala nätet.

3. Välj en TLS-metod med `--tls`:

   | Metod | Kräver |
   |---|---|
   | `letsencrypt` | Att port 443 nås från internet. Let's Encrypt får adressen i `--cert-email` men skickar inga meddelanden om utgångsdatum. |
   | `cloudflare` | `--cf-token`, för DNS-01-utmaningen |
   | `byo` | `--tls-cert` och `--tls-key` för ett PEM-certifikat som täcker båda domänerna. `--tls-ca` anger den CA som hälsokontrollen använder. |

4. Spara återställningspaketet. I en terminal avslutas installationen med att skriva ut det en gång: signeringsnycklarna och inloggningsuppgifterna till objektlagret. Det loggas aldrig och ingår aldrig i `--output json`. Du kan när som helst skriva ut det igen:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` skriver filen med behörigheter bara för ägaren. Utan flaggan skrivs paketet till stdout. `--bws-project <id>` kopierar dessutom nycklarna till ett projekt i Bitwarden Secrets Manager. Utan den lämnar nycklarna maskinen bara i återställningspaketet.

Serveravbildningen är som standard `ghcr.io/rediacc/server:latest`. `--image` väljer en annan referens, `--image-file` skickar en tar-fil från `docker save`, och `--local-image` sparar `--image` från den lokala Docker-installationen och skickar den. De två senare undviker att maskinen behöver nå ett register.

## Kontrollera status

```bash
rdc server status accounts.example.com
```

Statusen visar hälsa, nivå, certifikat och avbildning. `--machine` och `--repo` anger målet när enheten inte har någon installationspost för domänen.

## Passkeys och konfigurationslagring

[Konfigurationslagringen](/sv/docs/config-storage) kräver passkeys, och en webbläsare knyter en passkey till portalens domän. Servern tar båda värdena från sin publika adress, så en installation med `--domain` behöver ingen extra inställning. Två variabler i serverns `secrets.env` åsidosätter dem:

| Variabel | Värde |
|---|---|
| `WEBAUTHN_ORIGIN` | Adressen som man öppnar portalen på, till exempel `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domänen som passkeys knyts till: värden i den adressen eller en överordnad domän till den |

Servern startar inte med ett åsidosatt värde som inte kan fungera, och loggen anger vilket värde som ska rättas. På en IP-adress eller över vanlig HTTP erbjuder webbläsare inga passkeys. Servern körs då utan konfigurationslagring och loggar varför.

Byter du domän senare går befintliga passkeys inte längre att använda. Medlemmarna loggar in i konfigurationslagringen igen med sitt återställningskit och lägger till en ny passkey.

## Uppdatera

| Komponent | Kommando |
|---|---|
| CLI:t | `rdc update` |
| Rediacc-agenten på maskinen | `rdc machine setup <machine>` |
| Serveravbildning och mall | `rdc server upgrade <domain>` |

`rdc server upgrade` forkar repositoryt som en punkt att återgå till, lägger in den nya avbildningen, tillämpar mallen på nytt när den inbyggda är nyare och startar om. Kommandot godtar `--image`, `--image-file` och `--local-image` på samma sätt som installationen.

## Fjärrslutpunkt för MCP

Servern har också [fjärrslutpunkten för MCP](/sv/docs/ai-agents-mcp-remote) under `/mcp`, så en agent ansluter till `/mcp/g/<grantId>` på serverns egen domän i stället för till en adress på `mcp.<region>.rediacc.cloud`. Samma hanterare körs här som i molnet, mot serverns egen databas, med samma gränser på 60 anrop per minut och 5 pågående anrop per behörighet.

Verktygsanrop körs på en daemon som organisationen råder över, startad med `rdc serve --mode daemon` och `REDIACC_TOKEN` satt till en token med behörigheterna `proxy:exec` och `audit:write`, skapad av en ägare eller administratör (se [Proxy och exekverare](/sv/docs/proxy-and-executor)). Servern når den genom sin inställning `EXECUTOR_URL`, eller genom en URL till exekveraren som sparats på organisationen när en installation betjänar flera. URL:en måste vara HTTPS, eller HTTP enbart till en loopback-adress, och ett sparat CA-certifikat låser vilket certifikat daemonen får använda. En organisation utan någon användbar daemon får `EXECUTOR_NOT_MAPPED` eller `EXECUTOR_ENDPOINT_REFUSED` i stället för en annan organisations daemon. En licens som ett kommando behöver utfärdas i namnet på den person som anropade det.

Skillnader mot molnet:

- Cloudflare ligger inte emellan. De hemligheter som molnet förvarar som Worker-hemligheter är miljövariabler eller konfiguration på serverns värd, så åtkomsten till värden ersätter gränsen kring Worker-hemligheterna.
- De två nycklarna för signering av begäranden är slumpmässiga per process. En inloggning eller bekräftelse som pågår vid en omstart får göras om.
- OAuth-klienter som registreras genom ett metadatadokument kräver att servern hämtar det, så en värd utan internetåtkomst kan inte registrera dem. Agentens bearer-token fungerar fortfarande.

## Relaterat

- [Licensiering i egen drift](/sv/docs/on-premise-licensing): delegeringscertifikat och förnyelse
- [Egen drift: offline och CLI](/sv/docs/on-premise-offline): installationer i isolerade miljöer och CLI:t från servern
- [Licenskedja och delegering](/sv/docs/license-chain)
- [Utgivningskanaler](/sv/docs/release-channels)
