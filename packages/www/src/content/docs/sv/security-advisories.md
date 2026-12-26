---
title: Säkerhetsmeddelanden
description: Så når säkerhetsmeddelanden ett team, hur exponeringen kontrolleras, vem som godkänner en åtgärd och hur du styr vad som tas emot.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: sv
sourceHash: "07c071a3bfbb96a4"
---

# Säkerhetsmeddelanden

Rediacc bevakar offentliga sårbarhetskällor, sammanställer de poster som har betydelse och levererar dem till varje team som ett ärende. Ett ärende visar om teamets containrar är berörda, vem som hanterar det och vilken åtgärd som har valts och godkänts.

## Källor och det sammanställda flödet

- **Källposter** kommer från OSV-databasen och CISA:s lista Known Exploited Vulnerabilities. En källa som inte kan nås visas som inte hämtad sedan en viss tidpunkt, aldrig som ren.
- **Sammanställda meddelanden** är Rediaccs publicerade poster: berörda komponenter och versioner, ett exponeringstest, en prompt för åtgärden, en allvarlighetsgrad och en flagga för känd exploatering. De kommer som ett signerat flöde, och signaturen för varje post verifieras före användning.

Isolerade installationer importerar en flödesfil med `rdc advisory import <file>`.

## Inställningar

Kortet **Säkerhetsmeddelanden** i inställningarna anger lägsta allvarlighetsgrad, komponenter att hoppa över och om utskick till alla ska tas emot. Ett sådant utskick går till varje team eftersom det inte går att veta vilka som berörs innan det har kontrollerats. Det når som standard ägaren och teamets administratörer, och varje användare kan välja bort det. Team med stacketiketter får också matchande meddelanden ([Agentiska arbetsflöden](/sv/docs/agentic-operations#stack-labels)).

## Ärendetavlan

`/account/advisories` listar teamets ärenden med allvarlighetsgrad, status, berörda repositoryn och utslag, vem som ansvarar för ärendet, den gemensamma chatten och obesvarade frågor.

| Åtgärd | Effekt |
|---|---|
| **Kontrollera nu** | Kör exponeringskontrollen |
| **Rätta med AI** | Samtyckesklicket som startar modellen hos medlemmens egen leverantör |
| **Ta ärendet** | Markerar att medlemmen arbetar med det; andra ser vem som ansvarar och kan ansluta till chatten |
| **Hoppa över**, **Skjut upp** | Stänger ärendet med en motivering, eller döljer det i 1, 7 eller 30 dagar |

## Exponeringskontroll

`rdc advisory check <advisory-id> [<repo-ref>...]` kör meddelandets test mot containrar, utan något modellanrop, och ger varje container ett utslag: exponerad, sårbar men oåtkomlig, opåverkad eller okänd (behandlas aldrig som säker). Se [Säkerhetsmeddelanden: kontroller och åtgärder](/sv/docs/security-advisories-fixes#exposure-check).

## Strategier för åtgärder

[Strategierna](/sv/docs/security-advisories-fixes#strategies) är definierade, var och en med sin dataförlust angiven. Frågekortet som erbjuder dem är planerat men ännu inte inkopplat.

## Godkännanden

I dag arbetar assistenten i ärendets chatt som i vilken annan chatt som helst: den frågar före vissa steg, och andra steg kan köras utan fråga ([Assistentchatt](/sv/docs/ai-console#assistant-chat)). Planerat men ännu inte inkopplat: en teamadministratör besvarar frågan om strategi, omfattningen av godkännandet och varje val som innebär dataförlust, och det första svaret gäller och sparas med namnet på den som svarade.

När detta är inkopplat täcker ett godkännande ett enskilt steg, alla steg utan risk för data i den valda strategin för ett repository, samma strategi för alla berörda repositoryn eller ett stående tillstånd för meddelandets säkra steg på namngivna repositoryn. Ett godkännande är bundet till planen, så en annan plan behöver ett eget, och det går ut efter 24 timmar. Ett steg som kan förlora data godkänns aldrig i förväg: du får frågan när det körs, och inget stående tillstånd räcker för det.

### Godkänna från en avisering

1. Öppna aviseringen, som leder till `/account/approve/` med förfrågan.
2. Läs planen, som visas innan något efterfrågas.
3. Godkänn med en passkey som är bunden till den förfrågan. Utan passkey används den inloggade sessionen och en förstärkt verifiering.

Samma sida godkänner kommandon som CLI:t har skickat, med en matchningskod. Godkänn bara när den stämmer med koden som visas där kommandot kördes. En förfrågan som har gått ut kan inte godkännas.

## Sammanställning (root)

`/account/admin/advisories` är root-installationens redigeringssida. Den listar källposter, redigerar sammanställda meddelanden, förhandsgranskar dem mot testdata för exponeringstestet och publicerar eller drar tillbaka dem. **Utkast med AI** använder Rediacc-krediter. En flagga för utskick till alla öppnar ett ärende för varje team.

## Relaterat

- [Säkerhetsmeddelanden: kontroller och åtgärder](/sv/docs/security-advisories-fixes)
- [Agentiska arbetsflöden](/sv/docs/agentic-operations)
- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
