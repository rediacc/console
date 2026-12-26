---
title: "Säkerhetsmodell: godkännanden, nyckelbyte och återställning"
description: Rollerna för passkeys, hur farliga kommandon godkänns, vad som händer när organisationsnyckeln byts och vad som går att återställa.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: sv
sourceHash: "96b3df9a9269fc57"
---

# Säkerhetsmodell: godkännanden, nyckelbyte och återställning

Den här sidan tar upp de passkeys som låser upp och godkänner, godkännandelägena för farliga kommandon, nyckelbytet och återställningen. Den bredare modellen finns i [Säkerhetsmodell](/sv/docs/security-model).

## Roller för passkeys

| Roll | Passkey | Syfte |
|---|---|---|
| Upplåsningsnyckel | En passkey med PRF: en säkerhetsnyckel, en telefon, iCloud Keychain, Google Password Manager, 1Password | Öppnar konfigurationen |
| Godkännandenyckel | Vilken passkey som helst, även Bitwarden | Signerar godkännanden och öppnar aldrig konfigurationen |

Som standard gör en passkey båda om den kan låsa upp. En medlem eller organisationen kan kräva en separat godkännandenyckel. Varje medlem sparar återställningskoden och en andra upplåsningsnyckel.

## Godkännanden

- **Säkert läge (standard).** Ett tryck per farligt kommando. Varje godkännande signerar exakt det kommandot och är giltigt en gång.
- **Tillåt farliga åtgärder.** Organisationen aktiverar det (avstängt som standard). En medlem slår på det i 15 minuter till 8 timmar, en banner visas medan det är på, och det upphör när konfigurationen låses.
- **Omfattas inte.** Grand-repositoryn och borttagningar av hela repositoryn frågar även när Tillåt farliga åtgärder är på, och Tillåt farliga åtgärder omfattar inte kommandon som en AI föreslår. AI:n frågar medlemmen före vissa steg, och andra steg kan köras utan fråga.
- **Schemalagda rutiner.** Säkerhetskontroller, säkerhetskopieringar och hälsokontroller tillämpar bara de typer av åtgärder som en administratör har förhandsgodkänt, på de godkända maskinerna och repositoryna. Allt annat väntar på en person.

## Nyckelbyte

Ett byte av organisationsnyckeln har fyra effekter:

1. Varje nuvarande medlem vars kod administratören har jämfört får den nya nyckeln.
2. Alla konfigurationer och deras historik krypteras om med den nya nyckeln.
3. Serverns egen hemlighet ersätts.
4. Borttagna medlemmar får ingenting.

Två koder jämförs i ett samtal eller på plats: administratören skriver in varje medlems kod, och varje medlem skriver in valvkoden innan den nya nyckeln används. Servern visar ingen av koderna. En organisation kan i stället bjuda in alla medlemmar på nytt efter ett nyckelbyte.

## Vad som går att återställa

![Vägar för upplåsning och återställning](/img/security-unlock-recovery.svg)

| Situation | Återställning |
|---|---|
| Förlorad enhet | Lås upp med den andra upplåsningsnyckeln och lägg sedan till en ersättare |
| Förlorade upplåsningsnycklar | Lås upp med återställningskitet och registrera sedan en ny upplåsningsnyckel |
| Förlorat kit | Skapa det på nytt med en fungerande upplåsningsnyckel. Den gamla utskriften slutar fungera |
| Allt förlorat | En ägare eller administratör lägger till medlemmen igen |
| Den sista nyckelinnehavaren förlorar allt | Går inte att återställa, och därför efterfrågas en andra upplåsningsnyckel och en andra nyckelinnehavare |
| Medlem borttagen | Medlemmens nycklar och tokens försvinner direkt |

Servern nekar att en upplåsningsnyckel tas bort, att en medlem tas bort eller att en medlem lämnar, om det därefter skulle finnas färre än två nyckelinnehavare och ingen återställningskod.

## Relaterat

- [Säkerhetsmodell](/sv/docs/security-model)
- [Säkerhetsmeddelanden](/sv/docs/security-advisories#approvals)
- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
