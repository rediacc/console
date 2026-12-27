---
title: "ISO 27001 vastavus"
description: "Kuidas Rediacc vastab ISO 27001 lisa A kontrollidele varade haldamise, krüptograafia, varundamise, logimise ja võrguturvalisuse osas."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: et
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

ISO/IEC 27001:2022 on infoturbe juhtimissüsteemide (ISMS) rahvusvaheline standard. Viide: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc on üks ISMS-i tehniliste kontrollide komponent. See ei kata kõiki kontrolle ja see ei sertifitseeri organisatsiooni. Tabel vastendab kontrollid, mida see toetab.

## Lisa A vastendus

2022. aasta väljaanne rühmitab lisa A organisatsioonilisteks, inim-, füüsilisteks ja tehnoloogilisteks kontrollideks. Allolevad sildid nimetavad kontrolli teemat.

| Kontrolli teema | Rediacci võimekus |
|---------------|--------------------|
| Varade inventar | Igal hoidlal on unikaalne GUID. `rdc machine status <machine> --repositories` loetleb masina hoidlad. |
| Krüptograafia | Iga hoidla on puhkeolekus krüptitud oma võtmega. Kaugtoimingud töötavad SSH kaudu. Konfiguratsioonisalv on kliendis krüptitud. |
| Ligipääsukontroll | SSH-võtmed, IP-ga seotud ja meeskonnale ulatatud API tokenid, valikuline kaheastmeline autentimine. |
| Varundamine | `rdc repo push` ja `rdc repo pull` krüptitud sihtkohtadesse. `rdc repo admin validate` kontrollib terviklikkust. Vaata [Varunduse sihtkohad](/et/docs/backup-destinations). |
| Logimine ja jälgimine | Auditilogi salvestab autentimise, API tokenid, konfiguratsioonisalve, litsentsimise ja masinatoimingud. `rdc machine status` näitab masina tervist. |
| Võrguturvalisus | Üks Dockeri deemon ja võrk hoidla kohta, seega hoidlad omavahel ei suhtle. |
| Turvaline arendus | Hargnemised annavad testkeskkonnad tootmisega võrdsel tasemel. Hargnemine hoiab endiselt tootmisandmeid, kui neid pole puhastatud. |

## Varade haldamine

Iga hoidla on eraldi vara:

- Sellel on GUID, mis määratakse loomisel.
- `rdc machine status <machine> --repositories` näitab hoidlaid masina kohta.
- Hargnemissuhted salvestavad, kust kloonitud keskkond pärineb.

## Muudatuste haldamine

Hargnemise töövoog sobib muudatusprotsessi:

1. **Hargne.** `rdc repo fork` kopeerib tootmishoidla.
2. **Testi.** Rakenda ja valideeri muudatus hargnemisel.
3. **Edenda.** `rdc repo promote` vahetab hargnemise tootmisse.
4. **Audit.** Auditilogi salvestab iga toimingu ajatempli ja tegutseva identiteediga.

Auditilogi näitab, mida tehti, mitte seda, kas muudatus kiideti heaks. Heakskiit jääb organisatsiooni enda protsessi.

## Jälgimine

- Auditilogi eksport toetab perioodilisi turvaülevaateid.
- `rdc machine status <machine> --system` näitab masina tervist.
- `rdc repo admin validate` kontrollib hoidla terviklikkust pärast ootamatut seiskamist või varukoopiat.

## Organisatsiooni turvaseaded

Omanikud ja administraatorid määravad need kontrollid kogu organisatsioonile portaali lehel Org turvalisus. Selle lehe vastavuse eksport loetleb iga seade koos praeguse väärtuse, väärtusega igal turvatasemel ja allpool toodud A-lisa meetmetega, nii et audiitor saab ekspordist võetud valimit selle tabeliga võrrelda. Vaata [Organisatsiooni turvalisus](/et/docs/organization-security).

| Seade | Ekspordi võti | A-lisa meetmed |
|---|---|---|
| Nõua kahefaktorilist autentimist | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Kahefaktorilise autentimise ajapikendus (päeva) | `identity.twoFactorGraceDays` | A.8.5 |
| Seansi tegevusetuse ajalimiit (minutit) | `session.idleMinutes` | A.8.5 |
| Seansi kestus (tundi) | `session.absoluteHours` | A.8.5 |
| API tokeni maksimaalne kehtivus (päeva) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API tokenid peavad aeguma | `token.apiExpiryRequired` | A.5.18 |
| Agendiloa maksimaalne kehtivus (päeva) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Ühendatud tehisarud ei tohi paluda originaalide kustutamist | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Järelevalveta akna maksimaalne kestus (tundi) | `console.unattendedMaxHours` | A.8.2 |
| Kohustuslikud turvakirjad | `notice.mandatorySecurityMails` | A.8.15 |
| Kutsedomeenid | `membership.inviteDomains` | A.5.16 |
| Hoidla tegevusetuse lukustuse maksimum (minutit) | `config.maxIdleLockMinutes` | A.8.5 |
| Kinnitusakna maksimum (minutit) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Ohtlik lubamine | `config.dangerousAllow` | A.8.2 |
| Kutsu uuesti pärast võtmevahetust | `config.reinviteAfterKeyChange` | A.5.18 |
| Täiendava kinnituse miinimum | `config.stepupMinimum` | A.5.17, A.8.5 |
| Tehisintellekti režiimid keelatud | `console.aiModesDisabled` | A.8.2 |
| SSH-pääsme ajahorisont (päeva) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Hoidla ülevõtmine teise organisatsiooni poolt | `repository.takeover` | A.5.15, A.5.18 |
| Rakenduse koopia kõige avatum käivitusolek | `exposure.copiesStart` | A.5.15 |
| Iga rakenduse automaatne sulgemine kriitilise augu korral | `exposure.autoClose` | A.8.16 |
| Rakenduse kõige avatum olek (veel ei pakuta) | `exposure.appState` | A.5.15 |
| Nõua avamiseks pääsuvõtit | `config.requirePasskey` | A.8.5 |
| Eraldi kinnitusvõti | `config.requireSeparateApprovalKey` | A.8.2 |
| Meeskondade eraldamine | `config.teamIsolation` | A.5.15 |
| Turvakontakt | `notice.securityContact` | A.5.24 |

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Arhitektuur](/et/docs/architecture)
- [Repositooriumid](/et/docs/repositories)
