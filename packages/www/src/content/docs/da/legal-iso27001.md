---
title: "Overholdelse af ISO 27001"
description: "Hvordan Rediacc svarer til kontrollerne i ISO 27001 Anneks A for styring af aktiver, kryptografi, sikkerhedskopiering, logning og netværkssikkerhed."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: da
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 er den internationale standard for ledelsessystemer for informationssikkerhed (ISMS). Reference: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc er én komponent blandt de tekniske kontroller i et ISMS. Det dækker ikke alle kontroller, og det certificerer ikke en organisation. Tabellen viser de kontroller, det understøtter.

## Sammenhæng med Anneks A

2022-udgaven inddeler Anneks A i organisatoriske, personrelaterede, fysiske og teknologiske kontroller. Betegnelserne nedenfor angiver kontrolemnet.

| Kontrolemne | Funktion i Rediacc |
|---------------|--------------------|
| Fortegnelse over aktiver | Hvert repository har et entydigt GUID. `rdc machine status <machine> --repositories` viser repositories på en maskine. |
| Kryptografi | Hvert repository er krypteret i hvile med sin egen nøgle. Fjernhandlinger kører over SSH. Konfigurationslageret krypteres på klienten. |
| Adgangskontrol | SSH-nøgler, API-tokens med IP-binding og afgrænsning til teams samt valgfri tofaktorgodkendelse. |
| Sikkerhedskopiering | `rdc repo push` og `rdc repo pull` til krypterede destinationer. `rdc repo admin validate` kontrollerer integriteten. Se [Destinationer for sikkerhedskopier](/da/docs/backup-destinations). |
| Logning og overvågning | Revisionsloggen registrerer godkendelse, API-tokens, konfigurationslager, licenser og maskinhandlinger. `rdc machine status` viser maskinens tilstand. |
| Netværkssikkerhed | Én Docker-daemon og ét netværk pr. repository, så repositories ikke kommunikerer med hinanden. |
| Sikker udvikling | Forks giver testmiljøer, der svarer til produktionen. En fork indeholder stadig produktionsdata, medmindre den renses. |

## Styring af aktiver

Hvert repository er et selvstændigt aktiv:

- Det har et GUID, der tildeles ved oprettelsen.
- `rdc machine status <machine> --repositories` viser repositories pr. maskine.
- Forkrelationer registrerer, hvor et klonet miljø kommer fra.

## Ændringsstyring

Arbejdsgangen med forks passer til en ændringsproces:

1. **Fork.** `rdc repo fork` kopierer produktionsrepositoryet.
2. **Test.** Anvend og valider ændringen på forken.
3. **Promover.** `rdc repo promote` bytter forken ind i produktionen.
4. **Revider.** Revisionsloggen registrerer hver handling med tidsstempel og den handlende identitet.

Revisionsloggen viser, hvad der blev gjort, ikke om ændringen var godkendt. Godkendelsen forbliver i organisationens egen proces.

## Overvågning

- Eksport af revisionsloggen understøtter periodiske sikkerhedsgennemgange.
- `rdc machine status <machine> --system` viser maskinens tilstand.
- `rdc repo admin validate` kontrollerer repositoryets integritet efter en uventet nedlukning eller en sikkerhedskopiering.

## Organisationens sikkerhedsindstillinger
<!-- proof: settings-controls -->

Ejere og administratorer indstiller disse kontroller for hele organisationen på siden Organisationssikkerhed i portalen. Compliance-eksporten på den side viser hver indstilling med dens nuværende værdi, dens værdi på hvert sikkerhedsniveau og nedenstående kontroller i Anneks A, så en revisor kan kontrollere eksporten stikprøvevist mod denne tabel. Se [Organisationssikkerhed](/da/docs/organization-security).

| Indstilling | Eksportnøgle | Kontroller i Anneks A |
|---|---|---|
| Kræv tofaktorgodkendelse | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Respit for tofaktorgodkendelse (dage) | `identity.twoFactorGraceDays` | A.8.5 |
| Sessionens timeout ved inaktivitet (minutter) | `session.idleMinutes` | A.8.5 |
| Sessionens levetid (timer) | `session.absoluteHours` | A.8.5 |
| Maksimum for API-token (dage) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API-tokens skal udløbe | `token.apiExpiryRequired` | A.5.18 |
| Maksimum for agenttilladelse (dage) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Forbundne AI'er må ikke bede om at slette originaler | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Maksimum for uovervåget tidsrum (timer) | `console.unattendedMaxHours` | A.8.2 |
| Obligatoriske sikkerhedsmails | `notice.mandatorySecurityMails` | A.8.15 |
| Domæner for invitationer | `membership.inviteDomains` | A.5.16 |
| Maksimum for lagerets inaktivitetslås (minutter) | `config.maxIdleLockMinutes` | A.8.5 |
| Maksimum for godkendelsesperiode (minutter) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Tillad med risiko | `config.dangerousAllow` | A.8.2 |
| Ny invitation efter nøgleskift | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimum for ekstra bekræftelse | `config.stepupMinimum` | A.5.17, A.8.5 |
| Deaktiverede AI-tilstande | `console.aiModesDisabled` | A.8.2 |
| Horisont for SSH-pas (dage) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| En anden organisations overtagelse af et repository | `repository.takeover` | A.5.15, A.5.18 |
| Mest åbne start for en kopi af en app | `exposure.copiesStart` | A.5.15 |
| Luk automatisk alle apps ved et kritisk hul | `exposure.autoClose` | A.8.16 |
| Mest åbne tilstand for en app (tilbydes ikke endnu) | `exposure.appState` | A.5.15 |
| Kræv adgangsnøgle for at låse op | `config.requirePasskey` | A.8.5 |
| Separat godkendelsesnøgle | `config.requireSeparateApprovalKey` | A.8.2 |
| Teamisolering | `config.teamIsolation` | A.5.15 |
| Sikkerhedskontakt | `notice.securityContact` | A.5.24 |

## Relateret

- [Hvad compliance reelt kræver](/da/docs/legal-overview)
- [Arkitektur](/da/docs/architecture)
- [Repositories](/da/docs/repositories)
