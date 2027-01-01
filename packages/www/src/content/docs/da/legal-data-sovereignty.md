---
title: "Datasuverænitet"
description: "Sådan understøtter Rediaccs selvhostede arkitektur krav til dataplacering og datasuverænitet i jurisdiktioner verden over."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: da
sourceHash: "3326dac0ddf1fdf6"
---

Mange lande kræver, at personoplysninger gemmes og behandles inden for landets grænser, eller begrænser overførsler til udlandet. Repository-data i Rediacc bliver på maskiner, som kunden vælger, så når maskinerne placeres i den krævede jurisdiktion, bliver dataene der. Forks laves på den samme maskine, og sikkerhedskopier går til Rediaccs hostede lager eller til de destinationer, kunden konfigurerer.

Denne side viser de relevante love. Om en bestemt installation opfylder en lov, afhænger af, hvor maskinerne og destinationerne for sikkerhedskopier ligger, og det bestemmer kunden.

## Hvad selvhosting ændrer

| Egenskab | Hostet SaaS | Selvhostet Rediacc |
|----------|-------------|---------------------|
| Placering af repository-data | Leverandørens datacentre | Kundens maskiner |
| Grænseoverskridende overførsel af repository-data | Afhænger af leverandøren | Ingen for de kørende data, bortset fra det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser. Med Rediacc AI går chats til Anthropic, som kan behandle dem i USA, Europa, Asien og Australien og lagrer data i USA. Sikkerhedskopier går til kontoens region eller til den destination, kunden vælger |
| Adgangsoplysninger til kryptering | Ofte administreret af leverandøren | Opbevares i kundens konfiguration |
| Stagingkopier | Kan forlade kundens kontrol | Fork på samme maskine |

## Hvad der ikke er lokalt

Rediaccs kontotjeneste (portal, licenser, revisionslog, valgfrit konfigurationslager) hostes af Rediacc i den region, der vælges ved tilmeldingen. Den opbevarer kontodata, krypterede konfigurationsblobs og, hvor Rediaccs hostede backuplager bruges, krypterede sikkerhedskopier. Den kan ikke læse repository-dataene i dem. [Den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten er anderledes: de behandler kommandoer, deres output og det, de læser, i læsbar form, mens de arbejder. Se [Dataregioner](/da/docs/data-regions) for, hvor hver datatype ligger, og hvilke placeringer der er garanteret, og hvilke der tilstræbes efter bedste evne.

Tjenesten kører hos Cloudflare, et amerikansk selskab, medmindre kunden kører den på sin egen server. I EU-regionen gemmes konfigurationer, hostede sikkerhedskopier og revisionsfiler i EU. Konfigurationer og sikkerhedskopier er krypteret med nøgler, som kunden har; kontodata kan læses hos Cloudflare. På alle planer med en konto kan kunden i stedet køre kontotjenesten på sin egen server: se [On-premise-installation](/da/docs/on-premise). En sådan server kræver et certifikat, som Rediacc signerer. Når certifikatet er udløbet, accepterer maskinerne ingen nye eller fornyede licenser fra denne server. Kopiering og flytning af repositories venter også, indtil det er fornyet. Kørende applikationer fortsætter.

## Jurisdiktioner

Hver post angiver loven og den type regel, som selvhosting adresserer. Kontrollér den gældende tekst, før du bygger på den.

| Jurisdiktion | Lov | Relevant regel |
|--------------|-----|---------------|
| Den Europæiske Union | [GDPR](https://gdpr-info.eu/) | Overførsler ud af EU/EØS kræver et overførselsgrundlag. Se [Overholdelse af GDPR](/da/docs/legal-gdpr). |
| Kina | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Grænseoverskridende overførsler kan kræve en sikkerhedsvurdering. |
| Brasilien | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Sikkerhedsforanstaltninger og begrænsede internationale overførsler. |
| Indien | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Regeringen kan begrænse overførsler til lande, som den udpeger. |
| Tyrkiet | [KVKK](https://kvkk.gov.tr/en/) | Internationale overførsler er begrænsede. |
| Sydkorea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Kryptering af personoplysninger ved lagring og overførsel. |
| Japan | [APPI](https://www.ppc.go.jp/en/legal/) | Overførsler kræver tilstrækkelig beskyttelse hos modtageren. |
| Australien | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 om videregivelse til udlandet og APP 11 om sikkerhed. |
| De Forenede Arabiske Emirater | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Sikkerhedsforanstaltninger og begrænsede overførsler. |
| Saudi-Arabien | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Begrænsninger på overførsler og forventninger om lokal opbevaring. |
| Singapore | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Rimelig sikkerhed og grænser for overførsler. |
| Rusland | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Russiske borgeres personoplysninger gemmes på servere i Rusland. |

For love, der kræver kryptering eller sikkerhedsforanstaltninger, er kryptering i hvile pr. repository og isolation pr. repository de tekniske foranstaltninger, Rediacc leverer.

## Hold dataene inden for jurisdiktionen

1. Kør maskinerne i det krævede land eller den krævede region.
2. Peg destinationerne for sikkerhedskopier på lagerplads i samme jurisdiktion. Se [Destinationer for sikkerhedskopier](/da/docs/backup-destinations).
3. Vælg den kontoregion, der svarer til det juridiske krav. Valget er permanent.

## Relateret

- [Hvad compliance reelt kræver](/da/docs/legal-overview)
- [Dataregioner](/da/docs/data-regions)
- [Overholdelse af GDPR](/da/docs/legal-gdpr)
