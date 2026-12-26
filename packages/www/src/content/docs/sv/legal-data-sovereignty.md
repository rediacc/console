---
title: "Datasuveränitet"
description: "Hur Rediaccs självhostade arkitektur stöder krav på datalagringsplats och suveränitet i olika jurisdiktioner världen över."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: sv
sourceHash: "3326dac0ddf1fdf6"
---

Många länder kräver att personuppgifter lagras och behandlas inom landets gränser, eller begränsar överföringar till utlandet. Data i repositoryn i Rediacc stannar på maskiner som kunden väljer, så om maskinerna placeras i den jurisdiktion som krävs stannar innehållet där. Forkar görs på samma maskin, och säkerhetskopior går till lagret hos Rediacc eller till mål som kunden konfigurerar.

Den här sidan listar de berörda lagarna. Huruvida en viss driftsättning uppfyller en lag beror på var maskinerna och målen för säkerhetskopior finns, och det bestämmer kunden.

## Vad egen drift ändrar

| Egenskap | Hostad SaaS | Självhostad Rediacc |
|----------|-------------|---------------------|
| Plats för data i repositoryn | Leverantörens datacenter | Kundens maskiner |
| Överföring över gränser för data i repositoryn | Beror på leverantören | Ingen för data i drift, utom det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser. Med Rediacc AI går chattar till Anthropic, som kan behandla dem i Förenta staterna, Europa, Asien och Australien, och lagrar data i Förenta staterna. Säkerhetskopior går till kontoregionen eller till det mål kunden väljer |
| Inloggningsuppgifter för kryptering | Hanteras ofta av leverantören | Förvaras i kundens konfiguration |
| Stagingkopior | Kan lämna kundens kontroll | Fork på samma maskin |

## Vad som inte är lokalt

Kontotjänsten från Rediacc (portal, licensiering, granskningslogg, valfritt konfigurationslager) driftas av Rediacc i den region som väljs vid registreringen. Den innehåller kontodata, krypterade konfigurationsblobar och, när lagring för säkerhetskopior hos Rediacc används, krypterade säkerhetskopior. Den kan inte läsa data från repositoryna i dem. [Den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten är annorlunda: de behandlar kommandon, deras utdata och det de läser i läsbar form medan de arbetar. Se [Dataregioner](/sv/docs/data-regions) för var varje typ av data finns och vilka placeringar som garanteras eller bara sker efter bästa förmåga.

Tjänsten körs hos Cloudflare, ett amerikanskt företag, om kunden inte kör den på en egen server. I EU-regionen lagras konfigurationer, säkerhetskopior hos Rediacc och granskningsfiler inom EU. Konfigurationer och säkerhetskopior krypteras med nycklar som kunden har, medan kontodata kan läsas hos Cloudflare. Alla planer med konto kan i stället köra kontotjänsten på en egen server: se [Installation i egen drift](/sv/docs/on-premise). En sådan server behöver ett certifikat som Rediacc signerar. När certifikatet har löpt ut tar maskiner inte emot några nya eller förnyade licenser från servern. Att kopiera och flytta repositoryn väntar också tills certifikatet har förnyats. Applikationer som körs fortsätter.

## Jurisdiktioner

Varje post anger lagen och den typ av regel som egen drift hjälper till med. Kontrollera den gällande texten innan du förlitar dig på den.

| Jurisdiktion | Lag | Relevant regel |
|--------------|-----|---------------|
| Europeiska unionen | [GDPR](https://gdpr-info.eu/) | Överföringar utanför EU/EES kräver en överföringsmekanism. Se [Efterlevnad av GDPR](/sv/docs/legal-gdpr). |
| Kina | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Gränsöverskridande överföringar kan kräva en säkerhetsbedömning. |
| Brasilien | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Säkerhetsåtgärder och begränsade internationella överföringar. |
| Indien | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Regeringen kan begränsa överföringar till länder som den anger. |
| Turkiet | [KVKK](https://kvkk.gov.tr/en/) | Internationella överföringar är begränsade. |
| Sydkorea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Kryptering av personuppgifter vid lagring och överföring. |
| Japan | [APPI](https://www.ppc.go.jp/en/legal/) | Överföringar kräver tillräckligt skydd hos mottagaren. |
| Australien | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 om utlämnande till utlandet och APP 11 om säkerhet. |
| Förenade Arabemiraten | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Säkerhetsåtgärder och begränsade överföringar. |
| Saudiarabien | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Begränsningar för överföring och förväntningar om lokal lagring. |
| Singapore | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Rimlig säkerhet och gränser för överföring. |
| Ryssland | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Personuppgifter om ryska medborgare lagras på servrar i Ryssland. |

För lagar som kräver kryptering eller säkerhetsåtgärder är kryptering i vila per repository och isolering per repository de tekniska åtgärder som Rediacc ger.

## Behålla data i jurisdiktionen

1. Kör maskinerna i det land eller den region som krävs.
2. Rikta målen för säkerhetskopior till lagring i samma jurisdiktion. Se [Mål för säkerhetskopior](/sv/docs/backup-destinations).
3. Välj den kontoregion som motsvarar det rättsliga kravet. Valet är permanent.

## Relaterat

- [Vad regelefterlevnad faktiskt kräver](/sv/docs/legal-overview)
- [Dataregioner](/sv/docs/data-regions)
- [Efterlevnad av GDPR](/sv/docs/legal-gdpr)
