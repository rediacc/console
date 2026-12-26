---
title: "NIS2 och DORA"
description: "Hur Rediacc möter kraven i EU:s cybersäkerhetsdirektiv NIS2 och förordningen DORA om digital operativ motståndskraft."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: sv
sourceHash: "a0e6498565264559"
---

NIS2 och DORA ställer krav på cybersäkerhet och operativ motståndskraft för kritiska sektorer och EU:s finanssektor. Rediacc ger tekniska kontroller och bevis vid incidenter. Klassificeringen som väsentlig entitet, riskbedömningarna och anmälningarna ligger kvar hos organisationen.

## NIS2

[Direktiv (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) omfattar "väsentliga" och "viktiga" entiteter.

| Krav | Funktion i Rediacc |
|-------------|--------------------|
| Riskhantering (art. 21) | Kryptering i vila per repository, isolering per repository, åtkomst till maskiner endast via SSH, granskningslogg. |
| Incidenthantering (art. 21.2 b) | I betalda planer poster över nätverksflöden per repository, på en nivå som väljs för varje repository, och en tidslinje för utredningen. Flödesposterna visar volym och destination, inte innehåll. |
| Driftskontinuitet (art. 21.2 c) | `rdc repo push` och `rdc repo pull` till krypterade mål för säkerhetskopior, och forkar för återgång. |
| Leveranskedjan (art. 21.2 d) | Repositoryts data stannar på kundens maskiner, utom säkerhetskopiorna hos Rediacc och det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser. Säkerhetskopiorna hos Rediacc lagras krypterade hos Cloudflare, ett amerikanskt företag. Rediaccs kontotjänst är fortfarande en leverantör, om inte kunden driver den själv. Med Rediacc AI är Anthropic ytterligare en leverantör i kedjan. |
| Nätverkssäkerhet (art. 21.2 e) | En Docker-daemon och ett nätverk per repository. |
| Kryptering (art. 21.2 h) | Varje repository är krypterat i vila med en egen nyckel. Konfigurationslagret krypteras hos klienten. |
| Åtkomstkontroll (art. 21.2 i) | SSH-nycklar, API-tokens med avgränsade behörigheter och IP-bindning, valfri tvåfaktorsautentisering. |
| Incidentrapportering (art. 23) | När en incident deklareras startar klockorna för 24 timmar och 72 timmar. Månaden för slutrapporten räknas från anmälan. |

### Incidentrapportering

Deklarera incident registrerar när den blev känd och startar tre klockor från den tidpunkten: 24 timmar för den tidiga varningen, 72 timmar för incidentanmälan och en kalendermånad efter anmälan för slutrapporten. Varje etapp förbereds som en signerad rapport i PDF, JSON och STIX 2.1, med en fältmappning till direktivet.

Om en incident är betydande, och vad som skickas till CSIRT-enheten eller den behöriga myndigheten, förblir kundens bedömning och anmälan. Se [Incidenthantering](/sv/docs/incident-response) och [Incidentrapporter](/sv/docs/incident-reports).

## DORA

[Förordning (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) omfattar banker, försäkringsbolag, värdepappersföretag och leverantörer av kryptotillgångstjänster.

| Krav | Funktion i Rediacc |
|-------------|--------------------|
| Hantering av IKT-risker (art. 6) | Kryptering, isolering, granskningslogg och säkerhetskopiering som det tekniska kontrollskiktet. |
| Skydd (art. 9) | Kryptering i vila per repository, isolering per repository, åtkomst endast via SSH. |
| Upptäckt (art. 10) | Avvikelsedetektorer utlöser en säkerhetsvarning vid ovanlig trafik jämfört med en inlärd normalnivå per repository. De bevisar inte något intrång och omfattar bara repositoryn med insamling av flöden i en betald plan. Granskningsloggen stöder genomgång per användare och per team. |
| Åtgärder och återställning (art. 11) | Forkar för återgång och test av återställning, samt säkerhetskopiering till flera mål. |
| IKT-tredjepartsrisk (art. 28-30) | Repositoryts data stannar på institutionens infrastruktur, utom säkerhetskopiorna hos Rediacc och det som den hostade kommandotjänsten och AI-chatten läser. Säkerhetskopiorna hos Rediacc lagras krypterade hos Cloudflare, ett amerikanskt företag. Användningen av Rediaccs kontotjänst kan ändå behöva registreras som en IKT-tjänst. |
| Testning av motståndskraft (art. 24-27) | Testa mot en fork i stället för mot produktionen. |

### Testa mot en fork

1. Forka produktionsrepositoryt med `rdc repo fork`.
2. Kör testerna mot forken.
3. Ta bort forken med `rdc repo delete name:tag`.

Forken är en kopia på samma maskin som innehåller produktionsdata, så åtkomstkontroller och eventuell rensning av känsliga data gäller den på samma sätt som produktionen.

## Relaterat

- [Vad regelefterlevnad faktiskt kräver](/sv/docs/legal-overview)
- [Mål för säkerhetskopior](/sv/docs/backup-destinations)
- [Hantering av säkerhetsincidenter](/sv/docs/security-incident-response)
