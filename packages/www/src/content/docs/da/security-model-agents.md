---
title: "Sikkerhedsmodel: agenter og politik"
description: "Hvad en agenttilladelse og en fjern-MCP-URL kan nå, hvor længe de gælder, og hvordan organisationens og teamets politik begrænser dem."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: da
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Sikkerhedsmodel: agenter og politik

En AI-agent forbinder til Rediacc gennem en fjern-MCP-URL. Denne side beskriver, hvad den URL kan nå, og hvilken politik der begrænser den. Den bredere model står i [Sikkerhedsmodel](/da/docs/security-model).

## Agenter og fjern-MCP

![Forløbet for fjern-MCP](/img/security-remote-mcp-flow.svg)

En agenttilladelse er den nøgleholder, der står bag en fjern-MCP-URL. Den åbner én konfiguration, eller kun de maskiner og repositories, som tilladelsen angiver. En tilladelse, der angiver maskiner og ingen repositories, når de repositories, der ligger på de maskiner. Den indeholder aldrig organisationsnøglen. En agent læser højst det, dens person læser. Den hostede kommandotjeneste kan beholde de åbnede dele i sin arbejdshukommelse mellem kald, indtil tilladelsen ophører ([detaljer](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Levetid.** En URL gælder i 7 dage som standard og højst 30 dage, hvorefter den udløber eller tilbagekaldes. En klient med en udløbet tilladelse sendes til godkendelse på ny.
- **Omfang.** En tilladelse når én konfiguration i én region (eu, us eller asia). En URL, der præsenteres for en anden region, afvises med angivelse af den rigtige region og videresendes aldrig. On-premise-installationer er én region.
- **Godkendelse.** En agent handler kun, hvor både et menneskes tilvalg og politikkens loft tillader det. Nogle trin venter på en persons godkendelse, og andre trin kan køre uden et spørgsmål.
- **Grænser.** En agent kan ikke redigere politikken, læse værdier af hemmeligheder eller udvide sin egen tilladelse.
- **Rækkevidde ved læk.** URL'en alene åbner intet. En lækket adgangsoplysning handler som den pågældende bruger på dennes ene konfiguration, indtil tilladelsen udløber eller tilbagekaldes. Tilbagekald den i kontoportalen.

Output fra værktøjer når frem til den modeludbyder, brugeren forbinder, og som Rediacc ikke vælger. Se [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety).

### On-premise

On-premise-installationer har ingen hostet komponent på vejen. Adgangen til værten erstatter grænsen ved den hostede tjeneste, og værktøjskald kører på kundens egen kommandotjeneste.

## Politik

![Politikkens loft](/img/security-policy-ceiling.svg)

En agent handler kun, hvor både et menneskes tilvalg og fællesmængden af organisationens og teamets politik tillader det.

Politikken er en særskilt forseglet post. Serveren kan ikke læse den, og en genafspillet eller ombyttet post består ikke integritetskontrollen.

- **Hvem skriver den.** Kun en ejer eller administrator af organisationen skriver organisationens politik. En teamadministrator, ejer eller administrator skriver det pågældende teams politik.
- **Hvordan.** En skrivning kræver 2FA, en session med ekstra bekræftelse og en godkendelse.
- **Hvem læser den.** Hvert medlem og hver kommandotjeneste, der betjener dem.
- **Låse.** En indstilling, som organisationen låser, ignoreres i et teams politik.
- **Ingen politik.** En konfiguration uden politikpost bruger en standard efter rolle: ejere og administratorer må handle, medlemmer må ikke. Gennem kommandotjenesten ændrer selv en ejer eller administrator kun en original app med en adgangsnøgle til netop det trin. Der bedes om den i webkonsollen, også på assistentens kort, og `rdc --proxy` udskriver et link til godkendelsessiden. En tilsluttet AI ændrer ingen original.

## Relateret

- [Sikkerhedsmodel](/da/docs/security-model)
- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
- [Sikkerhedsmodel: konsol, maskiner og browser](/da/docs/security-model-console)
