---
title: "Naleving van ISO 27001"
description: "Hoe Rediacc aansluit op de beheersmaatregelen uit bijlage A van ISO 27001 voor beheer van bedrijfsmiddelen, cryptografie, back-up, logging en netwerkbeveiliging."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: nl
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 is de internationale norm voor managementsystemen voor informatiebeveiliging (ISMS). Referentie: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc is één onderdeel van de technische maatregelen in een ISMS. Het dekt niet elke beheersmaatregel en certificeert geen organisatie. De tabel zet op een rij welke maatregelen het ondersteunt.

## Overzicht van bijlage A

De editie van 2022 verdeelt bijlage A in organisatorische, mensgerichte, fysieke en technologische beheersmaatregelen. De labels hieronder noemen het onderwerp van de maatregel.

| Onderwerp | Mogelijkheid van Rediacc |
|---------------|--------------------|
| Inventaris van bedrijfsmiddelen | Elke repository heeft een unieke GUID. `rdc machine status <machine> --repositories` toont de repository's op een machine. |
| Cryptografie | Elke repository is in rust versleuteld met een eigen sleutel. Bewerkingen op afstand lopen via SSH. De configuratieopslag wordt op de client versleuteld. |
| Toegangsbeheer | SSH-sleutels, API-tokens met IP-binding en afbakening per team, optionele tweefactorauthenticatie. |
| Back-up | `rdc repo push` en `rdc repo pull` naar versleutelde bestemmingen. `rdc repo admin validate` controleert de integriteit. Zie [Back-upbestemmingen](/nl/docs/backup-destinations). |
| Logging en monitoring | Het auditlogboek legt authenticatie, API-tokens, de configuratieopslag, licenties en machinebewerkingen vast. `rdc machine status` toont de gezondheid van de machine. |
| Netwerkbeveiliging | Eén Docker-daemon en netwerk per repository, zodat repository's niet met elkaar communiceren. |
| Veilig ontwikkelen | Forks geven testomgevingen die gelijk zijn aan productie. Een fork bevat nog steeds productiegegevens, tenzij die zijn geschoond. |

## Beheer van bedrijfsmiddelen

Elke repository is een afzonderlijk bedrijfsmiddel:

- Ze heeft een GUID die bij het aanmaken is toegewezen.
- `rdc machine status <machine> --repositories` toont de repository's per machine.
- Fork-relaties leggen vast waar een gekloonde omgeving vandaan komt.

## Wijzigingsbeheer

De werkwijze met forks past in een wijzigingsproces:

1. **Forken.** `rdc repo fork` kopieert de productierepository.
2. **Testen.** Voer de wijziging door op de fork en controleer die.
3. **Promoveren.** `rdc repo promote` zet de fork in de plaats van productie.
4. **Auditen.** Het auditlogboek legt elke bewerking vast met een tijdstempel en de handelende identiteit.

Het auditlogboek toont wat er is gedaan, niet of de wijziging is goedgekeurd. De goedkeuring blijft in het eigen proces van de organisatie.

## Monitoring

- Een export van het auditlogboek ondersteunt periodieke beveiligingscontroles.
- `rdc machine status <machine> --system` toont de gezondheid van de machine.
- `rdc repo admin validate` controleert de integriteit van een repository na een onverwachte uitschakeling of een back-up.

## Beveiligingsinstellingen van de organisatie
<!-- proof: settings-controls -->

Eigenaren en beheerders stellen deze maatregelen voor de hele organisatie in op de pagina Organisatiebeveiliging in het portaal. De compliance-export op die pagina vermeldt elke instelling met de huidige waarde, de waarde op elk beveiligingsniveau en de beheersmaatregelen uit bijlage A hieronder, zodat een auditor de export steekproefsgewijs met deze tabel kan vergelijken. Zie [Organisatiebeveiliging](/nl/docs/organization-security).

| Instelling | Exportsleutel | Maatregelen uit bijlage A |
|---|---|---|
| Tweefactor verplichten | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Respijtperiode tweefactor (dagen) | `identity.twoFactorGraceDays` | A.8.5 |
| Time-out sessie bij inactiviteit (minuten) | `session.idleMinutes` | A.8.5 |
| Levensduur van een sessie (uren) | `session.absoluteHours` | A.8.5 |
| Maximum voor API-tokens (dagen) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API-tokens moeten verlopen | `token.apiExpiryRequired` | A.5.18 |
| Maximum voor agentmachtigingen (dagen) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Verbonden AI's mogen niet vragen om originelen te verwijderen | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Maximum voor tijdvenster zonder toezicht (uren) | `console.unattendedMaxHours` | A.8.2 |
| Verplichte beveiligingsmails | `notice.mandatorySecurityMails` | A.8.15 |
| Uitnodigingsdomeinen | `membership.inviteDomains` | A.5.16 |
| Maximum voor opslagvergrendeling bij inactiviteit (minuten) | `config.maxIdleLockMinutes` | A.8.5 |
| Maximum voor goedkeuringsvenster (minuten) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Gevaarlijk toestaan | `config.dangerousAllow` | A.8.2 |
| Opnieuw uitnodigen na sleutelwijziging | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimum voor extra verificatie | `config.stepupMinimum` | A.5.17, A.8.5 |
| Uitgeschakelde AI-modi | `console.aiModesDisabled` | A.8.2 |
| SSH-passen vooraf uitgegeven (dagen) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Overname van een repository door een andere organisatie | `repository.takeover` | A.5.15, A.5.18 |
| Meest open start van een kopie van een app | `exposure.copiesStart` | A.5.15 |
| Elke app vanzelf sluiten bij een kritiek lek | `exposure.autoClose` | A.8.16 |
| Meest open toestand van een app (nog niet aangeboden) | `exposure.appState` | A.5.15 |
| Passkey vereist om te ontgrendelen | `config.requirePasskey` | A.8.5 |
| Aparte goedkeuringssleutel | `config.requireSeparateApprovalKey` | A.8.2 |
| Teamisolatie | `config.teamIsolation` | A.5.15 |
| Beveiligingscontact | `notice.securityContact` | A.5.24 |

## Gerelateerd

- [Wat naleving werkelijk vraagt](/nl/docs/legal-overview)
- [Architectuur](/nl/docs/architecture)
- [Repository's](/nl/docs/repositories)
