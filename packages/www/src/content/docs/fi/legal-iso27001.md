---
title: "ISO 27001 -vaatimustenmukaisuus"
description: "Miten Rediacc vastaa ISO 27001:n liitteen A hallintakeinoja omaisuuden hallinnassa, salauksessa, varmuuskopioinnissa, lokituksessa ja verkkoturvallisuudessa."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: fi
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 on kansainvälinen standardi tietoturvallisuuden hallintajärjestelmille (ISMS). Viite: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc on yksi ISMS:n teknisten hallintakeinojen osa. Se ei kata kaikkia hallintakeinoja eikä sertifioi organisaatiota. Taulukossa esitetään hallintakeinot, joita se tukee.

## Liitteen A vastaavuudet

Vuoden 2022 versiossa liite A on ryhmitelty organisatorisiin, henkilöihin liittyviin, fyysisiin ja teknologisiin hallintakeinoihin. Alla olevat nimikkeet kertovat hallintakeinon aiheen.

| Hallintakeinon aihe | Rediaccin ominaisuus |
|---------------|--------------------|
| Omaisuusluettelo | Jokaisella säilöllä on yksilöllinen GUID. `rdc machine status <machine> --repositories` listaa koneen säilöt. |
| Salaus | Jokainen säilö on levossa salattu omalla avaimellaan. Etätoiminnot kulkevat SSH:n yli. Konfiguraatiovarasto salataan asiakaspäässä. |
| Pääsynhallinta | SSH-avaimet, API-tunnukset IP-sidonnalla ja tiimirajauksella sekä valinnainen kaksivaiheinen todennus. |
| Varmuuskopiointi | `rdc repo push` ja `rdc repo pull` salattuihin kohteisiin. `rdc repo admin validate` tarkistaa eheyden. Katso [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations). |
| Lokitus ja valvonta | Auditointiloki tallentaa todennuksen, API-tunnukset, konfiguraatiovaraston, lisensoinnin ja koneiden toiminnot. `rdc machine status` näyttää koneen kunnon. |
| Verkkoturvallisuus | Yksi Docker-daemon ja verkko säilöä kohti, joten säilöt eivät kommunikoi keskenään. |
| Turvallinen kehittäminen | Haaraumat antavat tuotantoa vastaavat testiympäristöt. Haaraumassa on edelleen tuotantotiedot, ellei niitä puhdisteta. |

## Omaisuuden hallinta

Jokainen säilö on erillinen omaisuuserä:

- Sillä on luonnin yhteydessä annettu GUID.
- `rdc machine status <machine> --repositories` näyttää säilöt konetta kohti.
- Haaraumasuhteet tallentavat, mistä kloonattu ympäristö on peräisin.

## Muutoksenhallinta

Haaraumiin perustuva työnkulku sopii muutosprosessiin:

1. **Haarauta.** `rdc repo fork` kopioi tuotantosäilön.
2. **Testaa.** Tee muutos haaraumaan ja varmista sen toiminta.
3. **Ylennä.** `rdc repo promote` vaihtaa haarauman tuotantoon.
4. **Auditoi.** Auditointiloki tallentaa jokaisen toiminnon aikaleiman ja tekijän kanssa.

Auditointiloki näyttää, mitä tehtiin, ei sitä, hyväksyttiinkö muutos. Hyväksyntä pysyy organisaation omassa prosessissa.

## Valvonta

- Auditointilokin vienti tukee säännöllisiä turvallisuuskatselmuksia.
- `rdc machine status <machine> --system` näyttää koneen kunnon.
- `rdc repo admin validate` varmistaa säilön eheyden odottamattoman sammumisen tai varmuuskopioinnin jälkeen.

## Organisaation turvallisuusasetukset
<!-- proof: settings-controls -->

Omistajat ja ylläpitäjät asettavat nämä hallintakeinot koko organisaatiolle portaalin Organisaation suojaus -sivulla. Sivun vaatimustenmukaisuustietojen vienti luettelee jokaisen asetuksen, sen nykyisen arvon, arvon kullakin turvallisuustasolla ja alla olevat liitteen A hallintakeinot, joten auditoija voi verrata otoksia viennistä tähän taulukkoon. Katso [Organisaation suojaus](/fi/docs/organization-security).

| Asetus | Viennin avain | Liitteen A hallintakeinot |
|---|---|---|
| Vaadi kaksivaiheinen todennus | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Kaksivaiheisen todennuksen siirtymäaika (päivää) | `identity.twoFactorGraceDays` | A.8.5 |
| Istunnon toimettomuuskatkaisu (minuuttia) | `session.idleMinutes` | A.8.5 |
| Istunnon enimmäiskesto (tuntia) | `session.absoluteHours` | A.8.5 |
| API-tunnuksen enimmäisaika (päivää) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API-tunnusten on vanhennuttava | `token.apiExpiryRequired` | A.5.18 |
| Agentin valtuutuksen enimmäisaika (päivää) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Yhdistetyt tekoälyt eivät saa pyytää alkuperäisten poistamista | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Valvomattoman aikaikkunan enimmäisaika (tuntia) | `console.unattendedMaxHours` | A.8.2 |
| Pakolliset tietoturvaviestit | `notice.mandatorySecurityMails` | A.8.15 |
| Kutsuttavat verkkotunnukset | `membership.inviteDomains` | A.5.16 |
| Varaston toimettomuuslukon enimmäisaika (minuuttia) | `config.maxIdleLockMinutes` | A.8.5 |
| Hyväksyntäikkunan enimmäisaika (minuuttia) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Dangerously allow -tila | `config.dangerousAllow` | A.8.2 |
| Kutsu uudelleen avaimen vaihdon jälkeen | `config.reinviteAfterKeyChange` | A.5.18 |
| Lisävahvistuksen vähimmäistaso | `config.stepupMinimum` | A.5.17, A.8.5 |
| Estetyt tekoälytilat | `console.aiModesDisabled` | A.8.2 |
| SSH-kulkuluvan aikaraja (päivää) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Säilön siirtyminen toiselle organisaatiolle | `repository.takeover` | A.5.15, A.5.18 |
| Avoimin tila, jossa sovelluksen kopio voi käynnistyä | `exposure.copiesStart` | A.5.15 |
| Jokaisen sovelluksen automaattinen sulkeminen kriittisen aukon takia | `exposure.autoClose` | A.8.16 |
| Sovelluksen avoimin tila (ei vielä tarjolla) | `exposure.appState` | A.5.15 |
| Vaadi pääsyavain avaamiseen | `config.requirePasskey` | A.8.5 |
| Erillinen hyväksyntäavain | `config.requireSeparateApprovalKey` | A.8.2 |
| Tiimien eristys | `config.teamIsolation` | A.5.15 |
| Tietoturvayhteyshenkilö | `notice.securityContact` | A.5.24 |

## Aiheeseen liittyvää

- [Vaatimustenmukaisuuden yleiskatsaus](/fi/docs/legal-overview)
- [Arkkitehtuuri](/fi/docs/architecture)
- [Säilöt](/fi/docs/repositories)
