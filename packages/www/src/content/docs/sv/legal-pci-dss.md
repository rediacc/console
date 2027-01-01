---
title: "Efterlevnad av PCI DSS"
description: "Hur Rediaccs kryptering, isolering per repository och granskningslogg motsvarar kraven i PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: sv
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 gäller alla organisationer som lagrar, behandlar eller överför kortinnehavaruppgifter. Referens: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc är ett infrastrukturverktyg och är inte en PCI-certifierad tjänst. Isoleringen och krypteringen av repositoryn kan minska antalet system som hanterar kortinnehavaruppgifter. Avgränsning, bevis och bedömning är fortfarande organisationens arbete tillsammans med dess bedömare.

## Koppling till kraven

| Krav | Funktion i Rediacc |
|-------------|--------------------|
| Req 1, säkerhetsåtgärder för nätverk | Varje repository körs i sin egen Docker-daemon och sitt eget nätverk, och containrar i olika repositoryn kommunicerar inte med varandra. |
| Req 2, säkra konfigurationer | Livscykelhooks i Rediaccfile gör konfigurationen reproducerbar. Krypteringsuppgifterna är slumpmässiga. |
| Req 3, skydda lagrade kontouppgifter | Varje repository är krypterat i vila med en egen nyckel. |
| Req 4, skydda data under överföring | Fjärråtgärder körs över SSH, och säkerhetskopieringen överför krypterade volymer. |
| Req 6, säker utveckling | En fork ger en testmiljö utan anslutning till produktionen. En fork innehåller fortfarande produktionsdata, så ta bort känsliga uppgifter ur den eller räkna in den i omfattningen. |
| Req 7, begränsa åtkomsten | Åtkomst till ett repository ger inte åtkomst till ett annat. Autentisering med SSH-nycklar. |
| Req 8, identifiera och autentisera | SSH-nycklar, avgränsade API-tokens med IP-bindning, valfri tvåfaktorsautentisering. |
| Req 9, fysisk åtkomst | Kunden har kontroll över maskinerna. Krypterade volymer kan inte läsas utan krypteringsuppgifterna. |
| Req 10, logga och övervaka | Granskningsloggen registrerar autentisering, API-tokens, konfigurationslagret, licensiering och maskinåtgärder. Den går att filtrera på användare, team, typ och datum och kan exporteras som JSON. |
| Req 12.8, tredjepartsleverantörer | Rediacc behandlar inte data i repositoryn, utom säkerhetskopior hos Rediacc, som det lagrar krypterade, och det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser när organisationen använder dem. |

## Nätverkssegmentering

Isolering är standard för varje repository, inte en uppsättning brandväggsregler som ska underhållas. Ett repository för betalningshantering har en egen Docker-daemon och ett eget nätverk, åtskilt från andra applikationer på samma maskin.

Bedömaren avgör om den här segmenteringen uppfyller Req 1 för en viss miljö med kortinnehavaruppgifter. Kontroller på värdnivå, maskinens egen brandvägg och åtkomsten till maskinen ligger utanför repositoryts gräns.

## Omfattning

Egen drift kan minska omfattningen på följande sätt:

- Ingen molnleverantör ingår i flödet av kortinnehavaruppgifter genom Rediacc.
- Krypteringsuppgifterna förvaras i kundens konfiguration.
- Kunden ansvarar för den fysiska säkerheten.

Rediaccs kontotjänst hanterar uppgifter om konton och licenser, inte innehållet i repositoryn. Håll kortinnehavaruppgifter borta från poster i konfigurationslagret, namn på repositoryn och taggar.

## Relaterat

- [Vad regelefterlevnad faktiskt kräver](/sv/docs/legal-overview)
- [Arkitektur](/sv/docs/architecture)
- [Kontosäkerhet](/sv/docs/account-security)
