---
title: "Efterlevnad av SOC 2"
description: "Så stöder Rediaccs granskningslogg, ändringsflöde och åtkomstkontroller arbetet med underlag för SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: sv
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 är ett ramverk för intygande från AICPA. En revisor prövar om en organisations kontroller fungerar mot fem Trust Services Criteria: säkerhet, tillgänglighet, riktighet i behandlingen, konfidentialitet och integritet. Referens: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc har ingen SOC 2-rapport för verktygen i egen drift och kan inte se till att en organisation uppfyller kraven. Rediacc ger tekniska kontroller och underlag som en revisor kan göra stickprov på.

## Koppling till kriterierna

| Kriterium | Förmåga i Rediacc |
|----------|--------------------|
| Säkerhet (CC6) | Kryptering i vila per repository, åtkomst till maskiner med SSH-nycklar, en Docker-daemon och ett nätverk per repository. Inloggningsuppgifterna förvaras i kundens konfiguration. |
| Tillgänglighet (A1) | Krypterade säkerhetskopior med `rdc repo push` och `rdc repo pull`, och forkar för återgång. Se [Mål för säkerhetskopior](/sv/docs/backup-destinations). |
| Riktighet i behandlingen (PI1) | Hookarna `up` och `down` i Rediaccfile gör driftsättningar upprepningsbara. `rdc repo admin validate` kontrollerar repositoryts integritet. |
| Konfidentialitet (C1) | Kryptering och isolering per repository. Konfigurationslagret krypteras hos klienten, och servern har bara chiffertext. |
| Integritet (P1-P8) | Repositorydata stannar på kundens maskiner, utom säkerhetskopior hos Rediacc, som är krypterade, och det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser. Krypteringsuppgifterna förvaras i kundens konfiguration. |

## Granskningsspår

Granskningsloggen registrerar:

- **Autentisering.** Inloggning, utloggning, lösenordsbyten, ändringar av tvåfaktorsautentisering och återkallande av sessioner.
- **Auktorisering.** Skapande och återkallande av API-tokens, rolländringar och teammedlemskap.
- **Konfiguration.** Push och pull mot konfigurationslagret, hantering av medlemmar och misslyckad åtkomst.
- **Licensiering.** Utfärdande av licenser och ändringar av abonnemang.
- **Maskinåtgärder.** Skapa, starta, stoppa och ta bort repositoryn, forkning, push och pull av säkerhetskopior, filsynkronisering och terminalsessioner.

Organisationens administratörer filtrerar på typ och datum på aktivitetssidan i portalen och exporterar JSON till sina egna verktyg. Se [Kontosäkerhet](/sv/docs/account-security).

## Ändringshantering

En fork ger en granskningsbar väg för ändringar från produktionens tillstånd.

1. Forka produktionsrepositoryt med `rdc repo fork`.
2. Genomför och testa ändringen på forken.
3. Befordra forken med `rdc repo promote`.

Maskinåtgärderna registreras i granskningsloggen med tidsstämpel och den identitet som agerade. Steg för godkännande och granskning är organisationens egen process, eftersom loggen visar vad som gjordes och inte om det godkändes.

## Åtkomstkontroll

- **Maskiner.** Autentisering med SSH-nycklar.
- **API-tokens.** Avgränsade behörigheter och valfri IP-bindning. Tokens återkallas när en medlem lämnar teamet.
- **Repositoryn.** Åtkomst till ett repository ger inte åtkomst till ett annat på samma maskin.
- **Konfigurationslagret.** Roterande tokens och omedelbart återkallande för medlemmar. Se [Konfigurationslagring](/sv/docs/config-storage).

## Organisationens säkerhetsinställningar

Ägare och administratörer ställer in dessa kontroller för hela organisationen på sidan Organisationens säkerhet i portalen. Exporten för regelefterlevnad på den sidan listar varje inställning med nuvarande värde, värdet på varje säkerhetsnivå och kriterierna nedan, så att en revisor kan göra stickprov i exporten mot den här tabellen. Se [Organisationens säkerhet](/sv/docs/organization-security).

| Inställning | Exportnyckel | SOC 2-kriterier |
|---|---|---|
| Kräv tvåfaktor | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Respittid för tvåfaktor (dagar) | `identity.twoFactorGraceDays` | CC6.1 |
| Sessionens tidsgräns vid inaktivitet (minuter) | `session.idleMinutes` | CC6.1 |
| Sessionens livslängd (timmar) | `session.absoluteHours` | CC6.1 |
| Längsta giltighet för API-token (dagar) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API-token måste ha slutdatum | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Längsta agentbehörighet (dagar) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Anslutna AI:er får inte be om att ta bort original | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Längsta obevakade fönster (timmar) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Obligatoriska säkerhetsmejl | `notice.mandatorySecurityMails` | CC7.2 |
| Domäner för inbjudningar | `membership.inviteDomains` | CC6.2 |
| Längsta tid till inaktivitetslås för lagret (minuter) | `config.maxIdleLockMinutes` | CC6.1 |
| Längsta godkännandefönster (minuter) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Tillåt farliga åtgärder | `config.dangerousAllow` | CC6.3, CC8.1 |
| Ny inbjudan efter nyckelbyte | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimikrav för förstärkt verifiering | `config.stepupMinimum` | CC6.1 |
| Avstängda AI-lägen | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Giltighetshorisont för SSH-pass (dagar) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| En annan organisations övertagande av ett repository | `repository.takeover` | CC6.2, CC6.3 |
| Mest öppna start för en kopia av en app | `exposure.copiesStart` | CC6.1, CC6.6 |
| Stäng varje app automatiskt vid ett kritiskt hål | `exposure.autoClose` | CC6.6, CC7.3 |
| Mest öppna läge för en app (erbjuds inte än) | `exposure.appState` | CC6.6 |
| Kräv passkey för upplåsning | `config.requirePasskey` | CC6.1 |
| Separat godkännandenyckel | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Teamisolering | `config.teamIsolation` | CC6.1, CC6.3 |
| Säkerhetskontakt | `notice.securityContact` | CC7.3 |

## Relaterat

- [Vad regelefterlevnad faktiskt kräver](/sv/docs/legal-overview)
- [Säkerhetsmodell](/sv/docs/security-model)
- [Repositoryn](/sv/docs/repositories)
