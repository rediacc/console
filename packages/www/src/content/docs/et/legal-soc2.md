---
title: "SOC 2 vastavus"
description: "Kuidas Rediacci auditilogi, muudatuste töövoog ja ligipääsukontrollid toetavad SOC 2 usaldusteenuste kriteeriumide tõendeid."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: et
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2 on AICPA kinnitusraamistik. Audiitor testib, kas organisatsiooni kontrollid toimivad viie usaldusteenuste kriteeriumi vastu: turvalisus, saadavus, töötlemise terviklikkus, konfidentsiaalsus ja privaatsus. Viide: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediaccil pole isehostitud tööriistale SOC 2 aruannet ja see ei saa organisatsiooni vastavaks teha. See pakub tehnilisi kontrolle ja tõendeid, millest audiitor saab valimi võtta.

## Kriteeriumide vastendus

| Kriteeriumid | Rediacci võimekus |
|----------|--------------------|
| Turvalisus (CC6) | Hoidlapõhine krüptimine puhkeolekus, SSH-võtmega ligipääs masinatele, üks Dockeri deemon ja võrk hoidla kohta. Mandaate hoitakse kliendi konfiguratsioonis. |
| Saadavus (A1) | Krüptitud varukoopiad käskudega `rdc repo push` ja `rdc repo pull` ning hargnemised tagasipööramiseks. Vaata [Varunduse sihtkohad](/et/docs/backup-destinations). |
| Töötlemise terviklikkus (PI1) | Rediaccfile'i konksud `up` ja `down` teevad juurutused korratavaks. `rdc repo admin validate` kontrollib hoidla terviklikkust. |
| Konfidentsiaalsus (C1) | Hoidlapõhine krüptimine ja eraldatus. Konfiguratsioonisalv on kliendis krüptitud ja server hoiab ainult šifritesti. |
| Privaatsus (P1-P8) | Hoidla andmed jäävad kliendi masinatesse, välja arvatud majutatud varukoopiad, mis on krüptitud, ja see, mida [majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus loevad. Krüptimismandaate hoitakse kliendi konfiguratsioonis. |

## Auditijälg

Auditilogi salvestab:

- **Autentimine.** Sisselogimine, väljalogimine, paroolimuudatused, kaheastmelise autentimise muudatused ja seansi tühistamine.
- **Autoriseerimine.** API tokeni loomine ja tühistamine, rollimuudatused ja meeskonna liikmesus.
- **Konfiguratsioon.** Konfiguratsioonisalve push ja pull, liikmete haldus ja ligipääsutõrked.
- **Litsentsimine.** Litsentsi väljastamine ja tellimuse muudatused.
- **Masinatoimingud.** Hoidla loomine, käivitamine, peatamine ja kustutamine, hargnemine, varukoopia push ja pull, failide sünkroonimine ja terminaliseansid.

Organisatsiooni administraatorid filtreerivad portaali tegevuslehel tüübi ja kuupäeva järgi ning ekspordivad JSON-i oma tööriistadele. Vaata [Konto turvalisus ja API ülevaade](/et/docs/account-security).

## Muudatuste haldamine

Hargnemine annab tootmisolekust ülevaadatava muudatuse tee.

1. Hargne tootmishoidla käsuga `rdc repo fork`.
2. Rakenda ja testi muudatus hargnemisel.
3. Edenda hargnemine käsuga `rdc repo promote`.

Masinatoimingud salvestatakse auditilogisse ajatempli ja tegutseva identiteediga. Heakskiidu- ja ülevaatussammud on organisatsiooni enda protsess, sest logi näitab, mida tehti, mitte seda, kas see kiideti heaks.

## Ligipääsukontroll

- **Masinad.** SSH-võtmega autentimine.
- **API tokenid.** Ulatatud õigused ja valikuline IP-ga sidumine. Tokenid tühistatakse, kui liige meeskonnast lahkub.
- **Hoidlad.** Ligipääs ühele hoidlale ei anna ligipääsu teisele samas masinas.
- **Konfiguratsioonisalv.** Roteeruvad tokenid ja liikme kohene tühistamine. Vaata [Konfiguratsioonisalv](/et/docs/config-storage).

## Organisatsiooni turvaseaded

Omanikud ja administraatorid määravad need kontrollid kogu organisatsioonile portaali lehel Org turvalisus. Selle lehe vastavuse eksport loetleb iga seade koos praeguse väärtuse, väärtusega igal turvatasemel ja allpool toodud kriteeriumidega, nii et audiitor saab ekspordist võetud valimit selle tabeliga võrrelda. Vaata [Organisatsiooni turvalisus](/et/docs/organization-security).

| Seade | Ekspordi võti | SOC 2 kriteeriumid |
|---|---|---|
| Nõua kahefaktorilist autentimist | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Kahefaktorilise autentimise ajapikendus (päeva) | `identity.twoFactorGraceDays` | CC6.1 |
| Seansi tegevusetuse ajalimiit (minutit) | `session.idleMinutes` | CC6.1 |
| Seansi kestus (tundi) | `session.absoluteHours` | CC6.1 |
| API tokeni maksimaalne kehtivus (päeva) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API tokenid peavad aeguma | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Agendiloa maksimaalne kehtivus (päeva) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Ühendatud tehisarud ei tohi paluda originaalide kustutamist | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Järelevalveta akna maksimaalne kestus (tundi) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Kohustuslikud turvakirjad | `notice.mandatorySecurityMails` | CC7.2 |
| Kutsedomeenid | `membership.inviteDomains` | CC6.2 |
| Hoidla tegevusetuse lukustuse maksimum (minutit) | `config.maxIdleLockMinutes` | CC6.1 |
| Kinnitusakna maksimum (minutit) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Ohtlik lubamine | `config.dangerousAllow` | CC6.3, CC8.1 |
| Kutsu uuesti pärast võtmevahetust | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Täiendava kinnituse miinimum | `config.stepupMinimum` | CC6.1 |
| Tehisintellekti režiimid keelatud | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH-pääsme ajahorisont (päeva) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Hoidla ülevõtmine teise organisatsiooni poolt | `repository.takeover` | CC6.2, CC6.3 |
| Rakenduse koopia kõige avatum käivitusolek | `exposure.copiesStart` | CC6.1, CC6.6 |
| Iga rakenduse automaatne sulgemine kriitilise augu korral | `exposure.autoClose` | CC6.6, CC7.3 |
| Rakenduse kõige avatum olek (veel ei pakuta) | `exposure.appState` | CC6.6 |
| Nõua avamiseks pääsuvõtit | `config.requirePasskey` | CC6.1 |
| Eraldi kinnitusvõti | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Meeskondade eraldamine | `config.teamIsolation` | CC6.1, CC6.3 |
| Turvakontakt | `notice.securityContact` | CC7.3 |

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Turvamudel](/et/docs/security-model)
- [Repositooriumid](/et/docs/repositories)
