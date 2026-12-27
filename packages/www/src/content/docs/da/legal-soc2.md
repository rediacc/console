---
title: "Overholdelse af SOC 2"
description: "Sådan understøtter Rediaccs revisionslog, ændringsforløb og adgangskontrol dokumentationen til SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: da
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 er en erklæringsstandard fra AICPA. En revisor tester, om en organisations kontroller virker i forhold til fem Trust Services Criteria: sikkerhed, tilgængelighed, behandlingsintegritet, fortrolighed og privatliv. Reference: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc har ikke en SOC 2-erklæring for de selvhostede værktøjer og kan ikke få en organisation til at overholde kravene. Rediacc leverer tekniske kontroller og dokumentation, som en revisor kan tage stikprøver af.

## Sammenhæng med kriterierne

| Kriterier | Mulighed i Rediacc |
|----------|--------------------|
| Sikkerhed (CC6) | Kryptering i hvile pr. repository, adgang til maskiner med SSH-nøgle, én Docker-daemon og ét netværk pr. repository. Adgangsoplysninger opbevares i kundens konfiguration. |
| Tilgængelighed (A1) | Krypterede sikkerhedskopier med `rdc repo push` og `rdc repo pull` samt forks til tilbagerulning. Se [Destinationer for sikkerhedskopier](/da/docs/backup-destinations). |
| Behandlingsintegritet (PI1) | Rediaccfile-hooks til `up` og `down` gør udrulninger gentagelige. `rdc repo admin validate` kontrollerer integriteten af repositoryet. |
| Fortrolighed (C1) | Kryptering og isolation pr. repository. Konfigurationslageret krypteres på klienten, og serveren har kun krypteret tekst. |
| Privatliv (P1-P8) | Repository-data bliver på kundens maskiner, bortset fra hostede sikkerhedskopier, som er krypterede, og det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser. Adgangsoplysningerne til krypteringen opbevares i kundens konfiguration. |

## Revisionsspor

Revisionsloggen registrerer:

- **Godkendelse af identitet.** Login, logout, ændring af adgangskode, ændring af tofaktorgodkendelse og tilbagekaldelse af sessioner.
- **Autorisation.** Oprettelse og tilbagekaldelse af API-tokens, ændring af roller og medlemskab af teams.
- **Konfiguration.** Push og pull til konfigurationslageret, administration af medlemmer og mislykkede adgangsforsøg.
- **Licenser.** Udstedelse af licenser og ændringer af abonnementer.
- **Handlinger på maskiner.** Oprettelse, start, stop og sletning af repositories, fork, push og pull af sikkerhedskopier, filsynkronisering og terminalsessioner.

Organisationens administratorer filtrerer efter type og dato på portalens aktivitetsside og eksporterer JSON til egne værktøjer. Se [Kontosikkerhed og API](/da/docs/account-security).

## Ændringsstyring

En fork giver en ændringsvej fra produktionens tilstand, som kan gennemgås.

1. Fork produktions-repositoryet med `rdc repo fork`.
2. Udfør og test ændringen på forken.
3. Forfrem forken med `rdc repo promote`.

Handlingerne på maskinen registreres i revisionsloggen med tidsstempel og den identitet, der handlede. Trin til godkendelse og gennemgang er organisationens egen proces, da loggen viser, hvad der blev gjort, og ikke, om det var godkendt.

## Adgangskontrol

- **Maskiner.** Godkendelse med SSH-nøgle.
- **API-tokens.** Afgrænsede rettigheder og valgfri binding til en IP-adresse. Tokens tilbagekaldes, når et medlem forlader teamet.
- **Repositories.** Adgang til ét repository giver ikke adgang til et andet på samme maskine.
- **Konfigurationslager.** Roterende tokens og øjeblikkelig tilbagekaldelse af medlemmer. Se [Konfigurationslager](/da/docs/config-storage).

## Organisationens sikkerhedsindstillinger
<!-- proof: settings-controls -->

Ejere og administratorer indstiller disse kontroller for hele organisationen på portalsiden Organisationssikkerhed. Compliance-eksporten på den side viser hver indstilling med dens aktuelle værdi, dens værdi på hvert sikkerhedsniveau og kriterierne nedenfor, så en revisor kan sammenholde stikprøver fra eksporten med denne tabel. Se [Organisationssikkerhed](/da/docs/organization-security).

| Indstilling | Nøgle i eksporten | SOC 2-kriterier |
|---|---|---|
| Kræv tofaktorgodkendelse | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Respit for tofaktorgodkendelse (dage) | `identity.twoFactorGraceDays` | CC6.1 |
| Sessionens timeout ved inaktivitet (minutter) | `session.idleMinutes` | CC6.1 |
| Sessionens levetid (timer) | `session.absoluteHours` | CC6.1 |
| Maksimum for API-token (dage) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API-tokens skal udløbe | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Maksimum for agenttilladelse (dage) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Forbundne AI'er må ikke bede om at slette originaler | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Maksimum for uovervåget tidsrum (timer) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Obligatoriske sikkerhedsmails | `notice.mandatorySecurityMails` | CC7.2 |
| Domæner for invitationer | `membership.inviteDomains` | CC6.2 |
| Maksimum for lagerets inaktivitetslås (minutter) | `config.maxIdleLockMinutes` | CC6.1 |
| Maksimum for godkendelsesperiode (minutter) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Tillad med risiko | `config.dangerousAllow` | CC6.3, CC8.1 |
| Ny invitation efter nøgleskift | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimum for ekstra bekræftelse | `config.stepupMinimum` | CC6.1 |
| Deaktiverede AI-tilstande | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Horisont for SSH-pas (dage) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| En anden organisations overtagelse af et repository | `repository.takeover` | CC6.2, CC6.3 |
| Mest åbne start for en kopi af en app | `exposure.copiesStart` | CC6.1, CC6.6 |
| Luk automatisk alle apps ved et kritisk hul | `exposure.autoClose` | CC6.6, CC7.3 |
| Mest åbne tilstand for en app (tilbydes ikke endnu) | `exposure.appState` | CC6.6 |
| Kræv adgangsnøgle for at låse op | `config.requirePasskey` | CC6.1 |
| Separat godkendelsesnøgle | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Teamisolering | `config.teamIsolation` | CC6.1, CC6.3 |
| Sikkerhedskontakt | `notice.securityContact` | CC7.3 |

## Relateret

- [Hvad compliance reelt kræver](/da/docs/legal-overview)
- [Sikkerhedsmodel](/da/docs/security-model)
- [Repositories](/da/docs/repositories)
