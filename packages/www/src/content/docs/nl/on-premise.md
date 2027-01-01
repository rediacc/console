---
title: "On-premise-installatie"
description: "Installeer de Rediacc-accountserver met één opdracht op een machine onder eigen beheer en houd die bijgewerkt."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: nl
sourceHash: "1dd0a3795414c4d9"
---

# On-premise-installatie

Rediacc kan de accountserver, het webportaal en de distributie van de CLI draaien op infrastructuur die de klant zelf beheert. `rdc server install` doet het hele werk op een machine die via SSH bereikbaar is: controles van de machine, het instellen van de Rediacc-agent, DNS, TLS, het genereren van sleutels, licenties, het opstarten en het account van de eigenaar. U heeft een geregistreerd account nodig (`rdc auth login`). De server beheert daarna zijn eigen licenties binnen de limieten van het abonnement.

Elke waarde heeft een optie. In een terminal wordt om een ontbrekende waarde gevraagd. Met `--yes` wordt niets gevraagd en wordt een ontbrekende waarde geweigerd. Elke stap wordt vastgelegd, dus bij opnieuw uitvoeren wordt overgeslagen wat al gedaan is.

## Installeren

De machine moet al bestaan: een server in een datacenter of een apparaat in het lokale netwerk. Virtuele machines in de cloud maakt u eerst aan met `rdc machine provision`.

1. Installeer op een geconfigureerde machine, of registreer een nieuwe met het adres:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` en `--name` stellen de SSH-poort en de geregistreerde machinenaam in.

2. Maak de DNS-records aan die de installatie toont. Ze noemt de A- en AAAA-records voor het domein van de server en het domein van de back-upopslag (`--store-domain`) en wacht tot de DNS beide domeinen kan vinden. Er wordt geen record in een zone geschreven. `--no-dns-wait` toont de records en gaat door, wat handig is bij een naam in het lokale netwerk.

3. Kies een TLS-methode met `--tls`:

   | Methode | Nodig |
   |---|---|
   | `letsencrypt` | Poort 443 bereikbaar vanaf internet. Let's Encrypt krijgt het adres van `--cert-email`, maar stuurt geen meldingen over het verlopen. |
   | `cloudflare` | `--cf-token`, voor de DNS-01-challenge |
   | `byo` | `--tls-cert` en `--tls-key` voor een PEM-certificaat dat beide domeinen dekt. `--tls-ca` noemt de CA die de gezondheidscontrole gebruikt. |

4. Bewaar de herstelbundel. In een terminal toont de installatie die aan het einde één keer: de ondertekeningssleutels en de inloggegevens van de objectopslag. De bundel wordt nooit gelogd en staat nooit in `--output json`. U kunt hem op elk moment opnieuw wegschrijven:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` schrijft het bestand met rechten die alleen voor de eigenaar gelden. Zonder deze optie gaat de bundel naar stdout. `--bws-project <id>` kopieert de sleutels ook naar een project in Bitwarden Secrets Manager. Zonder die optie verlaten sleutels de machine alleen in de herstelbundel.

De serverimage is standaard `ghcr.io/rediacc/server:latest`. `--image` kiest een andere referentie, `--image-file` levert een tar van `docker save` mee, en `--local-image` slaat de `--image` uit de lokale Docker op en levert die mee. Bij de laatste twee hoeft de machine geen toegang tot een registry te hebben.

## De status controleren

```bash
rdc server status accounts.example.com
```

De status toont de gezondheid, het niveau, het certificaat en de image. `--machine` en `--repo` noemen het doel als het apparaat geen installatierecord voor het domein heeft.

## Passkeys en configuratieopslag

[Configuratieopslag](/nl/docs/config-storage) heeft passkeys nodig, en een browser koppelt een passkey aan het domein van het portaal. De server haalt beide waarden uit zijn openbare adres, dus een installatie met `--domain` heeft geen extra instelling nodig. Twee variabelen in `secrets.env` van de server overschrijven ze:

| Variabele | Waarde |
|---|---|
| `WEBAUTHN_ORIGIN` | Het adres waarop mensen het portaal openen, bijvoorbeeld `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Het domein waaraan passkeys zijn gekoppeld: de host van dat adres of een bovenliggend domein ervan |

De server start niet met een overschrijving die niet kan werken, en het logboek noemt de waarde die u moet corrigeren. Op een IP-adres of via gewoon HTTP bieden browsers geen passkeys aan. De server draait dan zonder configuratieopslag en legt vast waarom.

Als u later het domein wijzigt, worden bestaande passkeys onbruikbaar. Leden loggen opnieuw in bij de configuratieopslag met hun herstelset en voegen een nieuwe passkey toe.

## Bijwerken

| Onderdeel | Opdracht |
|---|---|
| CLI | `rdc update` |
| De Rediacc-agent op de machine | `rdc machine setup <machine>` |
| Serverimage en sjabloon | `rdc server upgrade <domain>` |

`rdc server upgrade` forkt de repository als punt om naar terug te gaan, plaatst de nieuwe image, past het sjabloon opnieuw toe als het ingebouwde nieuwer is, en herstart. De opdracht accepteert `--image`, `--image-file` en `--local-image`, net als de installatie.

## Extern MCP-eindpunt

De server host ook het [externe MCP-eindpunt](/nl/docs/ai-agents-mcp-remote) onder `/mcp`, dus een agent verbindt met `/mcp/g/<grantId>` op het eigen domein van de server in plaats van met een adres `mcp.<region>.rediacc.cloud`. Hier draait dezelfde handler als in de cloud, op de eigen database van de server, met dezelfde limieten van 60 aanroepen per minuut en 5 gelijktijdige aanroepen per machtiging.

Aanroepen van tools draaien op een daemon die de organisatie beheert, gestart met `rdc serve --mode daemon` en `REDIACC_TOKEN` ingesteld op een token met de rechten `proxy:exec` en `audit:write`, gemaakt door een eigenaar of beheerder (zie [Proxy en executor](/nl/docs/proxy-and-executor)). De server bereikt de daemon via de instelling `EXECUTOR_URL`, of via een executor-URL die bij de organisatie is opgeslagen wanneer een installatie meerdere organisaties bedient. De URL moet HTTPS zijn, of HTTP alleen naar een loopback-adres, en een opgeslagen CA-certificaat pint het certificaat van de daemon vast. Een organisatie zonder bruikbare daemon krijgt `EXECUTOR_NOT_MAPPED` of `EXECUTOR_ENDPOINT_REFUSED` in plaats van de daemon van een andere organisatie. Een licentie die een opdracht nodig heeft, wordt uitgegeven op naam van de persoon die de opdracht heeft aangeroepen.

Verschillen met de cloud:

- Er staat geen Cloudflare in het pad. De geheimen die de cloud als Worker-geheimen bewaart, zijn omgevingsvariabelen of configuratie op de host van de server, dus toegang tot die host vervangt de grens van de Worker-geheimen.
- De twee sleutels voor het ondertekenen van verzoeken zijn willekeurig per proces. Een login of bevestiging die tijdens een herstart onderweg is, wordt opnieuw gevraagd.
- Voor OAuth-clients die zich registreren via een metadatadocument moet de server dat document ophalen, dus een host zonder internettoegang kan ze niet registreren. Het bearer-token van de agent werkt nog wel.

## Gerelateerd

- [Licenties voor on-premise](/nl/docs/on-premise-licensing): delegatiecertificaten en verlenging
- [On-premise offline en de CLI](/nl/docs/on-premise-offline): air-gapped installaties en de CLI vanaf de server
- [Licentieketen en delegatie](/nl/docs/license-chain)
- [Releasekanalen](/nl/docs/release-channels)
