---
title: "On-premise-installation"
description: "Installer Rediaccs kontoserver på en maskine, operatøren selv har kontrol over, med én kommando, og hold den opdateret."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: da
sourceHash: "1dd0a3795414c4d9"
---

# On-premise-installation

Rediacc kan køre kontoserveren, webportalen og distributionen af CLI'en på infrastruktur, som kunden har kontrol over. `rdc server install` klarer hele opgaven på en maskine, der kan nås over SSH: kontrol af maskinen, opsætning af Rediacc-agenten, DNS, TLS, generering af nøgler, licensering, opstart og ejerkontoen. Der kræves en registreret konto (`rdc auth login`). Serveren administrerer derefter sine egne licenser inden for planens grænser.

Hver værdi har et flag. På en terminal bliver du spurgt om en manglende værdi. Med `--yes` spørges der ikke om noget, og en manglende værdi afvises. Hvert trin registreres, så en gentagen kørsel springer det over, der allerede er gjort.

## Installer

Maskinen skal findes i forvejen: en server i et datacenter eller en enhed på det lokale netværk. Virtuelle maskiner i skyen oprettes først med `rdc machine provision`.

1. Installer på en konfigureret maskine, eller registrer en ny ud fra dens adresse:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` og `--name` angiver SSH-porten og maskinens registrerede navn.

2. Opret de DNS-poster, installationen udskriver. Den viser A- og AAAA-posterne for serverens domæne og domænet til dens backuplager (`--store-domain`) og venter, indtil begge kan slås op. Der skrives ingen poster i en zone. `--no-dns-wait` udskriver dem og fortsætter, hvilket passer til et navn på det lokale netværk.

3. Vælg en TLS-metode med `--tls`:

   | Metode | Kræver |
   |---|---|
   | `letsencrypt` | Port 443, der kan nås fra internettet. Let's Encrypt får adressen i `--cert-email`, men sender ingen meddelelser om udløb. |
   | `cloudflare` | `--cf-token` til DNS-01-challengen |
   | `byo` | `--tls-cert` og `--tls-key` til et PEM-certifikat, der dækker begge domæner. `--tls-ca` angiver den CA, som sundhedstjekket bruger. |

4. Gem gendannelsespakken. På en terminal slutter installationen med at udskrive den én gang: signeringsnøglerne og adgangsoplysningerne til objektlageret. Den logges aldrig og er aldrig en del af `--output json`. Du kan skrive den ud igen når som helst:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` skriver filen, så kun ejeren har rettigheder til den. Uden det valg sendes pakken til stdout. `--bws-project <id>` kopierer også nøglerne til et projekt i Bitwarden Secrets Manager. Uden det forlader nøglerne kun maskinen i gendannelsespakken.

Serverens image er som standard `ghcr.io/rediacc/server:latest`. `--image` vælger en anden reference, `--image-file` sender en tar-fil fra `docker save`, og `--local-image` gemmer det image, som `--image` angiver, fra den lokale Docker og sender det. Med de to sidste behøver maskinen ikke adgang til et registry.

## Kontrollér status

```bash
rdc server status accounts.example.com
```

Status viser sundhed, niveau, certifikat og image. `--machine` og `--repo` angiver målet, når enheden ikke har en registrering af installationen for domænet.

## Adgangsnøgler og konfigurationslager

[Konfigurationslageret](/da/docs/config-storage) kræver adgangsnøgler, og en browser knytter en adgangsnøgle til portalens domæne. Serveren tager begge værdier fra sin offentlige adresse, så en installation med `--domain` kræver ingen ekstra indstilling. To variabler i serverens `secrets.env` tilsidesætter dem:

| Variabel | Værdi |
|---|---|
| `WEBAUTHN_ORIGIN` | Den adresse, folk åbner portalen på, for eksempel `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Det domæne, adgangsnøglerne er bundet til: værtsnavnet i den adresse eller et overordnet domæne til det |

Serveren starter ikke med en tilsidesættelse, der ikke kan virke, og loggen nævner den værdi, der skal rettes. På en IP-adresse eller over almindelig HTTP tilbyder browsere ingen adgangsnøgler. Serveren kører så uden konfigurationslager og skriver årsagen i loggen.

Hvis domænet ændres senere, kan de eksisterende adgangsnøgler ikke længere bruges. Medlemmer logger ind på konfigurationslageret igen med deres gendannelsessæt og tilføjer en ny adgangsnøgle.

## Opdater

| Komponent | Kommando |
|---|---|
| CLI | `rdc update` |
| Rediacc-agenten på maskinen | `rdc machine setup <machine>` |
| Serverens image og skabelon | `rdc server upgrade <domain>` |

`rdc server upgrade` laver en fork af repositoryet som et punkt at rulle tilbage til, placerer det nye image, anvender skabelonen igen, når den indbyggede er nyere, og genstarter. Den accepterer `--image`, `--image-file` og `--local-image` ligesom installationen.

## Fjern-MCP-endepunkt

Serveren hoster også [fjern-MCP-endepunktet](/da/docs/ai-agents-mcp-remote) under `/mcp`, så en agent forbinder til `/mcp/g/<grantId>` på serverens eget domæne i stedet for en `mcp.<region>.rediacc.cloud`-adresse. Her kører den samme kode som i skyen, mod serverens egen database, med de samme grænser på 60 kald pr. minut og 5 igangværende kald pr. tilladelse.

Værktøjskald kører på en daemon, som organisationen har kontrol over, startet med `rdc serve --mode daemon` og `REDIACC_TOKEN` sat til et token med rettighederne `proxy:exec` og `audit:write`, oprettet af en ejer eller administrator (se [Proxy og executor](/da/docs/proxy-and-executor)). Serveren når den gennem sin indstilling `EXECUTOR_URL` eller gennem en executor-URL, der er gemt på organisationen, når en installation betjener flere. URL'en skal være HTTPS eller HTTP kun til en loopback-adresse, og et gemt CA-certifikat fastlåser daemonens certifikat. En organisation uden en brugbar daemon får `EXECUTOR_NOT_MAPPED` eller `EXECUTOR_ENDPOINT_REFUSED` i stedet for en anden organisations daemon. En licens, som en kommando kræver, udstedes i navnet på den person, der kaldte den.

Forskelle fra skyen:

- Trafikken går ikke gennem Cloudflare. De hemmeligheder, som skyen gemmer som Worker-hemmeligheder, er miljøvariabler eller konfiguration på serverens vært, så adgang til den vært træder i stedet for afgrænsningen med Worker-hemmeligheder.
- De to nøgler til signering af forespørgsler er tilfældige for hver proces. Et login eller en bekræftelse, der er i gang under en genstart, skal gennemføres igen.
- OAuth-klienter, der registrerer sig gennem et metadatadokument, kræver, at serveren henter det, så en vært uden internetadgang kan ikke registrere dem. Agentens bearer-token virker stadig.

## Relateret

- [Licenser til on-premise](/da/docs/on-premise-licensing): delegeringscertifikater og fornyelse
- [On-premise offline og CLI](/da/docs/on-premise-offline): installationer uden netadgang og CLI'en fra serveren
- [Licenskæde og delegering](/da/docs/license-chain)
- [Udgivelseskanaler](/da/docs/release-channels)
