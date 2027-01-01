---
title: "Inštalácia on-premise"
description: "Jedným príkazom nainštalujte server účtov Rediacc na stroj, ktorý má prevádzkovateľ pod kontrolou, a udržiavajte ho aktuálny."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: sk
sourceHash: "1dd0a3795414c4d9"
---

# Inštalácia on-premise

Rediacc dokáže prevádzkovať server účtov, webový portál a distribúciu CLI na infraštruktúre, ktorú ovláda zákazník. `rdc server install` vybaví celú úlohu na stroji dostupnom cez SSH: kontroly stroja, nastavenie agenta Rediacc, DNS, TLS, vytvorenie kľúčov, licencovanie, spustenie a účet vlastníka. Vyžaduje sa zaregistrovaný účet (`rdc auth login`). Server potom spravuje vlastné licencie v rámci limitov balíka.

Každá hodnota má svoj prepínač. V termináli sa inštalácia na chýbajúcu hodnotu opýta. S `--yes` sa nepýta na nič a chýbajúca hodnota sa odmietne. Každý krok sa zaznamenáva, takže opätovné spustenie preskočí to, čo je hotové.

## Inštalácia

Stroj už musí existovať: server v dátovom centre alebo zariadenie v sieti LAN. Cloudové virtuálne stroje sa najprv vytvárajú príkazom `rdc machine provision`.

1. Nainštalujte na nakonfigurovaný stroj alebo zaregistrujte nový podľa adresy:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` a `--name` nastavujú port SSH a názov zaregistrovaného stroja.

2. Vytvorte záznamy DNS, ktoré inštalácia vypíše. Uvedie záznamy A a AAAA pre doménu servera a doménu jeho úložiska záloh (`--store-domain`) a počká, kým sa obe preložia. Do zóny sa nezapisuje žiadny záznam. `--no-dns-wait` ich vypíše a pokračuje, čo vyhovuje názvu v sieti LAN.

3. Vyberte spôsob TLS prepínačom `--tls`:

   | Spôsob | Vyžaduje |
   |---|---|
   | `letsencrypt` | Port 443 dostupný z internetu. Let's Encrypt dostane adresu z `--cert-email`, ale upozornenia na koniec platnosti neposiela. |
   | `cloudflare` | `--cf-token`, na overenie DNS-01 |
   | `byo` | `--tls-cert` a `--tls-key` pre certifikát PEM pokrývajúci obe domény. `--tls-ca` určuje certifikačnú autoritu, ktorú použije kontrola stavu. |

4. Uložte balík na obnovenie. V termináli sa inštalácia skončí tým, že ho raz vypíše: podpisové kľúče a prihlasovacie údaje úložiska objektov. Nikdy sa nezaznamenáva a nikdy nie je súčasťou `--output json`. Kedykoľvek ho môžete zapísať znova:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` zapíše súbor s oprávneniami iba pre vlastníka. Bez tejto voľby ide balík na stdout. `--bws-project <id>` navyše skopíruje kľúče do projektu Bitwarden Secrets Manager. Bez nej kľúče opustia stroj iba v balíku na obnovenie.

Predvolený obraz servera je `ghcr.io/rediacc/server:latest`. `--image` vyberie iný odkaz, `--image-file` pošle archív tar z `docker save` a `--local-image` uloží `--image` z lokálnej inštalácie Docker a pošle ho. Pri posledných dvoch nemusí mať stroj prístup k registru.

## Kontrola stavu

```bash
rdc server status accounts.example.com
```

Výpis ukazuje stav servera, úroveň, certifikát a obraz. `--machine` a `--repo` určia cieľ, keď zariadenie nemá pre doménu záznam o inštalácii.

## Prístupové kľúče a úložisko konfigurácií

[Úložisko konfigurácií](/sk/docs/config-storage) potrebuje prístupové kľúče a prehliadač viaže prístupový kľúč na doménu portálu. Server si obe hodnoty berie zo svojej verejnej adresy, takže inštalácia s `--domain` nepotrebuje žiadne ďalšie nastavenie. Prepíšu ich dve premenné v súbore `secrets.env` servera:

| Premenná | Hodnota |
|---|---|
| `WEBAUTHN_ORIGIN` | Adresa, na ktorej ľudia otvárajú portál, napríklad `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Doména, na ktorú sú prístupové kľúče viazané: hostiteľ tejto adresy alebo jeho nadradená doména |

Server sa nespustí s hodnotou, ktorá nemôže fungovať, a záznam uvedie hodnotu, ktorú treba opraviť. Na IP adrese alebo cez obyčajné HTTP prehliadače prístupové kľúče neponúkajú. Server vtedy beží bez úložiska konfigurácií a do záznamu napíše prečo.

Neskoršia zmena domény urobí existujúce prístupové kľúče nepoužiteľnými. Členovia sa do úložiska konfigurácií prihlásia znova pomocou svojej súpravy na obnovenie a pridajú nový prístupový kľúč.

## Aktualizácia

| Súčasť | Príkaz |
|---|---|
| CLI | `rdc update` |
| Agent Rediacc na stroji | `rdc machine setup <machine>` |
| Obraz a šablóna servera | `rdc server upgrade <domain>` |

`rdc server upgrade` vytvorí fork repozitára ako bod návratu, umiestni nový obraz, znova uplatní šablónu, ak je vstavaná novšia, a reštartuje. Prijíma `--image`, `--image-file` a `--local-image` rovnako ako inštalácia.

## Vzdialený koncový bod MCP

Server hostí aj [vzdialený koncový bod MCP](/sk/docs/ai-agents-mcp-remote) pod `/mcp`, takže agent sa pripája na `/mcp/g/<grantId>` na vlastnej doméne servera namiesto adresy `mcp.<region>.rediacc.cloud`. Beží tu rovnaká obslužná logika ako v cloude, nad vlastnou databázou servera, s rovnakými limitmi 60 volaní za minútu a 5 súčasne prebiehajúcich volaní na jedno povolenie.

Volania nástrojov bežia na démone, ktorý ovláda organizácia, spustenom príkazom `rdc serve --mode daemon` s premennou `REDIACC_TOKEN` nastavenou na token s rozsahmi `proxy:exec` a `audit:write`, ktorý vytvoril vlastník alebo správca (pozrite si [Proxy a vykonávač](/sk/docs/proxy-and-executor)). Server sa k nemu dostane cez svoje nastavenie `EXECUTOR_URL` alebo cez URL vykonávača uloženú pri organizácii, keď inštalácia obsluhuje viac organizácií. URL musí byť HTTPS, prípadne HTTP iba na adresu loopback, a uložený certifikát CA pripne certifikát démona. Organizácia bez použiteľného démona dostane chybu `EXECUTOR_NOT_MAPPED` alebo `EXECUTOR_ENDPOINT_REFUSED`, nie prístup k démonu inej organizácie. Licencia, ktorú príkaz potrebuje, sa vydá na meno osoby, ktorá ho zavolala.

Rozdiely oproti cloudu:

- Prevádzka nejde cez Cloudflare. Tajomstvá, ktoré cloud drží ako tajomstvá služby Worker, sú na hostiteľovi servera premennými prostredia alebo konfiguráciou, takže hranicu tajomstiev služby Worker nahrádza prístup k tomuto hostiteľovi.
- Dva kľúče na podpisovanie požiadaviek sú pre každý proces náhodné. Prihlásenie alebo potvrdenie, ktoré prebieha počas reštartu, sa vyžiada znova.
- Klienti OAuth, ktorí sa registrujú cez dokument s metadátami, potrebujú, aby si ho server stiahol, takže hostiteľ bez prístupu na internet ich zaregistrovať nemôže. Token agenta typu bearer funguje aj tak.

## Súvisiace

- [Licencovanie on-premise](/sk/docs/on-premise-licensing): delegačné certifikáty a ich obnovenie
- [On-premise offline a CLI](/sk/docs/on-premise-offline): inštalácie v izolovanej sieti a CLI zo servera
- [Reťaz licencií a delegovanie](/sk/docs/license-chain)
- [Kanály vydaní](/sk/docs/release-channels)
