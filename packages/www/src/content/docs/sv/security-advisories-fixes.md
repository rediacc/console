---
title: "Säkerhetsmeddelanden: kontroller och åtgärder"
description: "Exponeringskontrollen och de åtgärdsstrategier som agenten erbjuder för ett berört repository, vad var och en gör med data och frågorna som ställs före en övningsfork."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: sv
sourceHash: "3d13867263b71051"
---

# Säkerhetsmeddelanden: kontroller och åtgärder

Exponeringskontrollen visar om ett repository är berört. Strategierna nedan är de åtgärder som finns för ett berört repository, var och en med sin dataförlust angiven. Frågekortet som erbjuder dem i agenten och teamadministratörens godkännande av en åtgärd ([Säkerhetsmeddelanden](/sv/docs/security-advisories#approvals)) är planerade men ännu inte inkopplade: i dag genomför du en strategi med de `rdc`-kommandon den anger.

## Exponeringskontroll

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Kontrollen kör säkerhetsmeddelandets test mot containrarna, utan något modellanrop. Ett test läser av en version, ett miljövärde, en träff i konfigurationen eller en containers exponering och använder bara tillåtna binärfiler. Testets signatur verifieras först. Varje container får ett utslag.

| Utslag | Betydelse |
|---|---|
| Exposed | Berörd och nåbar |
| Vulnerable, unreachable | Berörd men inte nåbar |
| Unaffected | Inte berörd |
| Unknown | Kunde inte läsas; behandlas aldrig som säker |

Kommandot avslutas med `1` när ett repository inte kunde läsas.

## Strategier

| Strategi | Vad som händer | Dataförlust |
|---|---|---|
| Öva på en fork och tillämpa sedan på plats | Åtgärden körs först på en fork och sedan på repositoryt efter en ögonblicksbild. Rekommenderas | Ingen när det lyckas. En återgång förlorar senare skrivningar |
| På plats med en ögonblicksbild | Ta en ögonblicksbild, tillämpa, verifiera. För uppgraderingar på patchnivå | En återgång förlorar senare skrivningar |
| Åtgärda på en fork och befordra sedan | Forken befordras och de gamla data behålls i en fork som säkerhetskopia | Skrivningar mellan forkningen och befordran |
| Befordra med skrivstopp | Skrivningar stoppas, en sista fork åtgärdas och befordras, sedan återupptas skrivningarna | Ingen. Driftstoppet är lika långt som skrivstoppet |
| Befordra och ta igen ändringar | Ändringar sedan forkningen slås ihop före befordran | Möjlig, eftersom sammanslagningen arbetar på filer. Inte för repositoryn med databasvolymer; inget hindrar det ännu |
| Blue-green med byte av rutt | Trafiken växlar till den åtgärdade forken och kan växla tillbaka direkt | Skrivningar som forken inte har sett |
| Canary | En viktad andel av trafiken går först till den åtgärdade avbildningen. Bara repositoryn i kluster | Ingen |
| Säkerhetskopiera först | Säkerhetskopiera, tillämpa på plats, återställ vid fel | En återställning förlorar senare skrivningar |
| Begränsa utan uppgradering | En konfigurationsändring tar bort utlösaren | Tillgänglighet, inte data |
| Hoppa över, skjut upp eller acceptera risken | Ärendets status ändras med en motivering | Ingen |

## Före en övningsfork

Planerat: agenten ska ställa två frågor före en övningsfork, rekommendera det snävaste valet och visa sin åtgärdsprompt skrivskyddad i chatten som ”Prompt från Rediacc, revision N”. Tills dess ställer du in båda för hand:

1. **Utgående nätverkstrafik** för forken: en ny fork får `registry`, så själva forken når ingenting utanför och bara dess Docker-daemon hämtar avbildningar. Själva forken kan fortfarande slå upp namn via namnservrarna på sin maskin, och `none` sätter stopp även för det. `rdc repo policy set <fork> --egress` sätter `none`, `registry`, `open` eller en värdlista (forken når de angivna värdarna), se [Utgående trafik från forkar](/sv/docs/repositories-limits#fork-egress).
2. **Datamontering**: `rdc repo fork --read-only` kör forkens containrar mot en skrivskyddad vy av dess data.

## Att välja

- Välj helst övningen när repositoryt har data som inte går att återskapa.
- Använd skrivstopp när ingen skrivning får gå förlorad och ett kort driftstopp kan accepteras.
- Använd begränsning när det ännu inte finns någon rättad version.

## Relaterat

- [Säkerhetsmeddelanden](/sv/docs/security-advisories)
- [Forkar](/sv/docs/repositories)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
