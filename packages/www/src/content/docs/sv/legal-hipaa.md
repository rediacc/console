---
title: "Efterlevnad av HIPAA"
description: "Så motsvarar Rediaccs arkitektur för kryptering och isolering skyddsåtgärderna i HIPAA för hälsouppgifter."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: sv
sourceHash: "25d5c42c279aecac"
---

Health Insurance Portability and Accountability Act (HIPAA) fastställer amerikanska standarder för skydd av skyddade hälsouppgifter (PHI) hos omfattade verksamheter och deras affärspartner. Fullständig text: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc tillhandahåller tekniska skyddsåtgärder. Efterlevnad av HIPAA kräver också policyer, riskanalys, utbildning och avtal som ingen programvara ger.

## Tekniska skyddsåtgärder

| Krav | Hänvisning | Vad Rediacc gör |
|-------------|-----------|--------------------|
| Åtkomstkontroll | 45 CFR 164.312(a) | Autentisering med SSH-nycklar, API-tokens med avgränsade behörigheter och IP-bindning, isolering mellan repositoryn. |
| Granskningskontroller | 45 CFR 164.312(b) | Granskningsloggen omfattar autentisering, API-tokens, konfigurationslagret, licensiering och maskinåtgärder, med granskning per användare och team och JSON-export. |
| Riktighet | 45 CFR 164.312(c) | Forkar behåller en kopia av de ursprungliga data före en ändring. `rdc repo admin validate` kontrollerar det krypterade repositoryt, dess filsystem och dess konfiguration. |
| Kryptering | 45 CFR 164.312(a)(2)(iv) | Varje repository krypteras i vila med en egen nyckel. Konfigurationslagret krypteras hos klienten. |
| Säkerhet vid överföring | 45 CFR 164.312(e) | Fjärråtgärder körs över SSH, och säkerhetskopior överför krypterade volymer. |

## Administrativa och fysiska skyddsåtgärder

| Krav | Vad Rediacc gör |
|-------------|--------------------|
| Personalens åtkomst | API-tokens med avgränsade behörigheter och teambaserad åtkomst, där tokens återkallas när någon tas bort från teamet. |
| Säkerhetsincidenter | Granskningsloggen registrerar vem som gjorde vad för de åtgärder den omfattar. Flödesposter för betalda planer, som visar volym och mål och inte innehåll, är planerade och ännu inte tillgängliga på konton som Rediacc driver. Ingen särskild HIPAA-rapport skapas. |
| Beredskapsplanering | Krypterad säkerhetskopiering till flera mål med `rdc repo push` och `rdc repo pull`, och forkar för återställning. |
| Säkerhet för lokaler och enheter | Kunden styr maskinerna. Ett repository som inte är monterat är en krypterad volym som inte går att läsa utan inloggningsuppgifterna. |

## Avtal med affärspartner (BAA)

Rediaccs programvara körs på kundens infrastruktur. Data i repositoryn passerar inte Rediaccs system, utom säkerhetskopior hos Rediacc, som är krypterade med nycklar som kunden har, och det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser när kunden använder dem. Rediacc självt erbjuder inget BAA. Rediacc AI får inte användas med hälsouppgifter. Ett BAA behövs vanligtvis med infrastrukturleverantören, till exempel en moln- eller samlokaliseringsleverantör.

Det valfria konfigurationslagret synkroniserar konfigurationer som krypterats hos klienten genom Rediaccs kontoserver, som inte kan dekryptera dem. Om Rediaccs kontotjänst behöver ett BAA beror på vad organisationen lagrar i den. Håll PHI borta från konfigurationsposter, repositorynamn och taggar, och stäm av bedömningen med en jurist.

## Utvecklingskopior

En fork av ett repository med PHI innehåller PHI. `up()`-hookar i Rediaccfile kan köra organisationens egna skript efter en fork för att ta bort PHI och tokens. Rediacc avidentifierar inte data på egen hand, så kontrollera resultatet innan utvecklarna använder kopian.

## Relaterat

- [Vad regelefterlevnad faktiskt kräver](/sv/docs/legal-overview)
- [Konfigurationslagring](/sv/docs/config-storage)
- [Säkerhetsmodell](/sv/docs/security-model)
