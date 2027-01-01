---
title: "Naleving van SOC 2"
description: "Hoe het auditlogboek, de wijzigingsworkflow en de toegangscontroles van Rediacc bewijs leveren voor de SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: nl
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 is een attestatiekader van de AICPA. Een auditor toetst of de beheersmaatregelen van een organisatie werken ten opzichte van vijf Trust Services Criteria: beveiliging, beschikbaarheid, verwerkingsintegriteit, vertrouwelijkheid en privacy. Referentie: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc heeft geen SOC 2-rapport voor de self-hosted tooling en kan een organisatie niet conform maken. Het levert technische maatregelen en bewijs waaruit een auditor steekproeven kan trekken.

## Koppeling met de criteria

| Criteria | Mogelijkheid van Rediacc |
|----------|--------------------|
| Beveiliging (CC6) | Versleuteling in rust per repository, toegang tot machines met SSH-sleutels, één Docker-daemon en netwerk per repository. Inloggegevens worden in de configuratie van de klant bewaard. |
| Beschikbaarheid (A1) | Versleutelde back-ups met `rdc repo push` en `rdc repo pull`, en forks om terug te draaien. Zie [Back-upbestemmingen](/nl/docs/backup-destinations). |
| Verwerkingsintegriteit (PI1) | De hooks `up` en `down` van de Rediaccfile maken deployments herhaalbaar. `rdc repo admin validate` controleert de integriteit van de repository. |
| Vertrouwelijkheid (C1) | Versleuteling en isolatie per repository. De configuratieopslag wordt op de client versleuteld, en de server bewaart alleen versleutelde tekst. |
| Privacy (P1-P8) | Gegevens van repository's blijven op de machines van de klant, behalve gehoste back-ups, die versleuteld zijn, en wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat lezen. De versleutelingsgegevens worden in de configuratie van de klant bewaard. |

## Auditspoor

Het auditlogboek legt vast:

- **Authenticatie.** Inloggen, uitloggen, wachtwoordwijzigingen, wijzigingen van tweefactorauthenticatie en het intrekken van sessies.
- **Autorisatie.** Het aanmaken en intrekken van API-tokens, wijzigingen van rollen en lidmaatschap van teams.
- **Configuratie.** Push en pull van de configuratieopslag, ledenbeheer en mislukte toegang.
- **Licenties.** De uitgifte van licenties en wijzigingen van abonnementen.
- **Bewerkingen op machines.** Repository's aanmaken, starten, stoppen en verwijderen, fork, push en pull van back-ups, bestandssynchronisatie en terminalsessies.

Beheerders van de organisatie filteren op type en datum op de pagina Activiteit van het portaal en exporteren JSON voor hun eigen tools. Zie [Accountbeveiliging](/nl/docs/account-security).

## Wijzigingsbeheer

Een fork geeft een controleerbare weg voor wijzigingen vanuit de toestand van productie.

1. Maak een fork van de productierepository met `rdc repo fork`.
2. Breng de wijziging aan op de fork en test die daar.
3. Promoveer de fork met `rdc repo promote`.

De bewerkingen op machines worden met een tijdstempel en de handelende identiteit in het auditlogboek vastgelegd. De stappen voor goedkeuring en beoordeling zijn een eigen proces van de organisatie, want het logboek toont wat is gedaan en niet of het is goedgekeurd.

## Toegangsbeheer

- **Machines.** Authenticatie met SSH-sleutels.
- **API-tokens.** Rechten met een beperkt bereik en optionele binding aan een IP-adres. Tokens worden ingetrokken wanneer een lid het team verlaat.
- **Repository's.** Toegang tot één repository geeft geen toegang tot een andere op dezelfde machine.
- **Configuratieopslag.** Roterende tokens en onmiddellijk intrekken van leden. Zie [Configuratieopslag](/nl/docs/config-storage).

## Beveiligingsinstellingen van de organisatie
<!-- proof: settings-controls -->

Eigenaren en beheerders stellen deze maatregelen voor de hele organisatie in op de pagina Organisatiebeveiliging van het portaal. De compliance-export op die pagina toont elke instelling met de huidige waarde, de waarde op elk beveiligingsniveau en de onderstaande criteria, zodat een auditor de export steekproefsgewijs aan deze tabel kan toetsen. Zie [Organisatiebeveiliging](/nl/docs/organization-security).

| Instelling | Exportsleutel | SOC 2-criteria |
|---|---|---|
| Tweefactor verplichten | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Respijtperiode tweefactor (dagen) | `identity.twoFactorGraceDays` | CC6.1 |
| Time-out sessie bij inactiviteit (minuten) | `session.idleMinutes` | CC6.1 |
| Levensduur van een sessie (uren) | `session.absoluteHours` | CC6.1 |
| Maximum voor API-tokens (dagen) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API-tokens moeten verlopen | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Maximum voor agentmachtigingen (dagen) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Verbonden AI's mogen niet vragen om originelen te verwijderen | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Maximum voor tijdvenster zonder toezicht (uren) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Verplichte beveiligingsmails | `notice.mandatorySecurityMails` | CC7.2 |
| Uitnodigingsdomeinen | `membership.inviteDomains` | CC6.2 |
| Maximum voor opslagvergrendeling bij inactiviteit (minuten) | `config.maxIdleLockMinutes` | CC6.1 |
| Maximum voor goedkeuringsvenster (minuten) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Gevaarlijk toestaan | `config.dangerousAllow` | CC6.3, CC8.1 |
| Opnieuw uitnodigen na sleutelwijziging | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimum voor extra verificatie | `config.stepupMinimum` | CC6.1 |
| Uitgeschakelde AI-modi | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH-passen vooraf uitgegeven (dagen) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Overname van een repository door een andere organisatie | `repository.takeover` | CC6.2, CC6.3 |
| Meest open start van een kopie van een app | `exposure.copiesStart` | CC6.1, CC6.6 |
| Elke app vanzelf sluiten bij een kritiek lek | `exposure.autoClose` | CC6.6, CC7.3 |
| Meest open toestand van een app (nog niet aangeboden) | `exposure.appState` | CC6.6 |
| Passkey vereist om te ontgrendelen | `config.requirePasskey` | CC6.1 |
| Aparte goedkeuringssleutel | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Teamisolatie | `config.teamIsolation` | CC6.1, CC6.3 |
| Beveiligingscontact | `notice.securityContact` | CC7.3 |

## Gerelateerd

- [Wat naleving werkelijk vraagt](/nl/docs/legal-overview)
- [Beveiligingsmodel](/nl/docs/security-model)
- [Repository's](/nl/docs/repositories)
