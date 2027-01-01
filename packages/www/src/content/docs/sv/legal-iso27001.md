---
title: Efterlevnad av ISO 27001
description: Hur Rediacc svarar mot åtgärderna i ISO 27001 bilaga A för tillgångshantering, kryptografi, säkerhetskopiering, loggning och nätverkssäkerhet.
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: sv
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 är den internationella standarden för ledningssystem för informationssäkerhet (ISMS). Referens: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc är en komponent bland de tekniska åtgärderna i ett ISMS. Det täcker inte varje åtgärd och det certifierar inte en organisation. Tabellen visar de åtgärder som det stöder.

## Koppling till bilaga A

2022 års utgåva delar in bilaga A i organisatoriska, personrelaterade, fysiska och tekniska åtgärder. Etiketterna nedan anger åtgärdens ämne.

| Åtgärdens ämne | Förmåga i Rediacc |
|---------------|--------------------|
| Förteckning över tillgångar | Varje repository har ett unikt GUID. `rdc machine status <machine> --repositories` listar repositoryn på en maskin. |
| Kryptografi | Varje repository krypteras i vila med en egen nyckel. Fjärråtgärder körs över SSH. Konfigurationslagret krypteras hos klienten. |
| Åtkomstkontroll | SSH-nycklar, API-tokens med IP-bindning och avgränsning per team, valfri tvåfaktorsautentisering. |
| Säkerhetskopiering | `rdc repo push` och `rdc repo pull` till krypterade mål. `rdc repo admin validate` kontrollerar integriteten. Se [Mål för säkerhetskopior](/sv/docs/backup-destinations). |
| Loggning och övervakning | Granskningsloggen registrerar autentisering, API-tokens, konfigurationslager, licensiering och maskinåtgärder. `rdc machine status` visar maskinens hälsa. |
| Nätverkssäkerhet | En Docker-daemon och ett nätverk per repository, så repositoryn kommunicerar inte med varandra. |
| Säker utveckling | Forkar ger testmiljöer som motsvarar produktionen. En fork innehåller fortfarande produktionsdata om den inte har rensats. |

## Tillgångshantering

Varje repository är en egen tillgång:

- Det får ett GUID när det skapas.
- `rdc machine status <machine> --repositories` visar repositoryn per maskin.
- Forkrelationer registrerar var en klonad miljö kommer ifrån.

## Ändringshantering

Arbetsflödet med forkar passar i en ändringsprocess:

1. **Forka.** `rdc repo fork` kopierar produktionsrepositoryt.
2. **Testa.** Genomför och validera ändringen på forken.
3. **Befordra.** `rdc repo promote` byter in forken i produktion.
4. **Granska.** Granskningsloggen registrerar varje åtgärd med tidsstämpel och den identitet som agerade.

Granskningsloggen visar vad som har gjorts, inte om ändringen var godkänd. Godkännandet sker i organisationens egen process.

## Övervakning

- Export av granskningsloggen stöder regelbundna säkerhetsgenomgångar.
- `rdc machine status <machine> --system` visar maskinens hälsa.
- `rdc repo admin validate` verifierar repositoryts integritet efter en oväntad avstängning eller en säkerhetskopiering.

## Organisationens säkerhetsinställningar

Ägare och administratörer gör dessa inställningar för hela organisationen på sidan Organisationens säkerhet i portalen. Exporten för regelefterlevnad på den sidan listar varje inställning med nuvarande värde, värdet på varje säkerhetsnivå och åtgärderna i bilaga A nedan, så att en revisor kan göra stickprov i exporten mot den här tabellen. Se [Organisationens säkerhet](/sv/docs/organization-security).

| Inställning | Exportnyckel | Åtgärder i bilaga A |
|---|---|---|
| Kräv tvåfaktor | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Respittid för tvåfaktor (dagar) | `identity.twoFactorGraceDays` | A.8.5 |
| Sessionens tidsgräns vid inaktivitet (minuter) | `session.idleMinutes` | A.8.5 |
| Sessionens livslängd (timmar) | `session.absoluteHours` | A.8.5 |
| Längsta giltighet för API-token (dagar) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API-token måste ha slutdatum | `token.apiExpiryRequired` | A.5.18 |
| Längsta agentbehörighet (dagar) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Anslutna AI:er får inte be om att ta bort original | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Längsta obevakade fönster (timmar) | `console.unattendedMaxHours` | A.8.2 |
| Obligatoriska säkerhetsmejl | `notice.mandatorySecurityMails` | A.8.15 |
| Domäner för inbjudningar | `membership.inviteDomains` | A.5.16 |
| Längsta tid till inaktivitetslås för lagret (minuter) | `config.maxIdleLockMinutes` | A.8.5 |
| Längsta godkännandefönster (minuter) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Tillåt farliga åtgärder | `config.dangerousAllow` | A.8.2 |
| Ny inbjudan efter nyckelbyte | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimikrav för förstärkt verifiering | `config.stepupMinimum` | A.5.17, A.8.5 |
| Avstängda AI-lägen | `console.aiModesDisabled` | A.8.2 |
| Giltighetshorisont för SSH-pass (dagar) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| En annan organisations övertagande av ett repository | `repository.takeover` | A.5.15, A.5.18 |
| Mest öppna start för en kopia av en app | `exposure.copiesStart` | A.5.15 |
| Stäng varje app automatiskt vid ett kritiskt hål | `exposure.autoClose` | A.8.16 |
| Mest öppna läge för en app (erbjuds inte än) | `exposure.appState` | A.5.15 |
| Kräv passkey för upplåsning | `config.requirePasskey` | A.8.5 |
| Separat godkännandenyckel | `config.requireSeparateApprovalKey` | A.8.2 |
| Teamisolering | `config.teamIsolation` | A.5.15 |
| Säkerhetskontakt | `notice.securityContact` | A.5.24 |

## Relaterat

- [Vad regelefterlevnad faktiskt kräver](/sv/docs/legal-overview)
- [Arkitektur](/sv/docs/architecture)
- [Repositoryn](/sv/docs/repositories)
