---
title: "Atitiktis SOC 2"
description: "Kaip Rediacc audito žurnalas, pakeitimų eiga ir prieigos valdymas padeda surinkti įrodymus pagal SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: lt
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 yra AICPA patvirtinimo (attestation) sistema. Auditorius tikrina, ar organizacijos kontrolės priemonės veikia pagal penkis patikimų paslaugų kriterijus (Trust Services Criteria): saugumą, pasiekiamumą, tvarkymo vientisumą, konfidencialumą ir privatumą. Šaltinis: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc neturi SOC 2 ataskaitos dėl kliento serveriuose diegiamų įrankių ir negali padaryti, kad organizacija atitiktų reikalavimus. Ji suteikia technines kontrolės priemones ir įrodymus, kuriuos auditorius gali tikrinti imtimis.

## Atitiktis kriterijams

| Kriterijus | Rediacc galimybė |
|----------|--------------------|
| Saugumas (CC6) | Kiekvienos saugyklos duomenys ramybės būsenoje šifruojami atskirai, prieiga prie įrenginių per SSH raktą, kiekvienai saugyklai atskiras Docker demonas ir tinklas. Prisijungimo duomenys laikomi kliento konfigūracijoje. |
| Pasiekiamumas (A1) | Šifruotos atsarginės kopijos su `rdc repo push` ir `rdc repo pull`, taip pat atšakos grįžimui atgal. Žr. [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations). |
| Tvarkymo vientisumas (PI1) | Rediaccfile `up` ir `down` kabliai užtikrina pakartojamą diegimą. `rdc repo admin validate` tikrina saugyklos vientisumą. |
| Konfidencialumas (C1) | Atskiras kiekvienos saugyklos šifravimas ir izoliacija. Konfigūracijų duomenų saugykla šifruojama kliento pusėje, o serveris laiko tik šifruotą tekstą. |
| Privatumas (P1-P8) | Saugyklos duomenys lieka kliento įrenginiuose, išskyrus debesijos atsargines kopijas, kurios yra užšifruotos, ir tai, ką perskaito [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis. Šifravimo duomenys laikomi kliento konfigūracijoje. |

## Audito pėdsakas

Audito žurnale įrašoma:

- **Autentifikavimas.** Prisijungimas, atsijungimas, slaptažodžio pakeitimai, dviejų veiksnių autentifikavimo pakeitimai ir seansų atšaukimas.
- **Autorizavimas.** API žetonų sukūrimas ir panaikinimas, vaidmenų pakeitimai ir narystė komandose.
- **Konfigūracija.** Konfigūracijų siuntimas į duomenų saugyklą ir atsisiuntimas iš jos, narių valdymas ir nesėkmingi prieigos bandymai.
- **Licencijavimas.** Licencijų išdavimas ir prenumeratos pakeitimai.
- **Įrenginių operacijos.** Saugyklos sukūrimas, paleidimas, sustabdymas ir ištrynimas, atšakos kūrimas, atsarginių kopijų siuntimas ir atsisiuntimas, failų sinchronizavimas ir terminalo seansai.

Organizacijos administratoriai portalo puslapyje „Veikla“ filtruoja įrašus pagal tipą ir datą ir eksportuoja JSON savo įrankiams. Žr. [Paskyros saugumas ir API](/lt/docs/account-security).

## Pakeitimų valdymas

Atšaka suteikia peržiūrimą pakeitimų kelią, pradedant nuo gamybinės aplinkos būsenos.

1. Sukurkite gamybinės saugyklos atšaką su `rdc repo fork`.
2. Atlikite ir išbandykite pakeitimą atšakoje.
3. Paverskite atšaką pagrindine saugykla su `rdc repo promote`.

Įrenginių operacijos įrašomos audito žurnale su laiko žyma ir veiksmą atlikusia tapatybe. Patvirtinimo ir peržiūros žingsniai yra pačios organizacijos procesas, nes žurnalas rodo, kas buvo padaryta, o ne ar tai buvo patvirtinta.

## Prieigos valdymas

- **Įrenginiai.** Autentifikavimas SSH raktu.
- **API žetonai.** Apibrėžtos teisės ir neprivalomas susiejimas su IP. Nariui palikus komandą, žetonai panaikinami.
- **Saugyklos.** Prieiga prie vienos saugyklos nesuteikia prieigos prie kitos tame pačiame įrenginyje.
- **Konfigūracijų duomenų saugykla.** Keičiami žetonai ir nedelsiamas nario prieigos panaikinimas. Žr. [Konfigūracijų duomenų saugykla](/lt/docs/config-storage).

## Organizacijos saugumo nustatymai

Savininkai ir administratoriai šias kontrolės priemones visai organizacijai nustato portalo puslapyje „Organizacijos saugumas“. To puslapio atitikties eksporte išvardytas kiekvienas nustatymas su dabartine reikšme, reikšme kiekviename saugumo lygyje ir toliau nurodytais kriterijais, todėl auditorius gali imtimis sutikrinti eksportą su šia lentele. Žr. [Organizacijos saugumas](/lt/docs/organization-security).

| Nustatymas | Eksporto raktas | SOC 2 kriterijai |
|---|---|---|
| Reikalauti dviejų veiksnių autentifikavimo | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Dviejų veiksnių autentifikavimo lengvatinis laikotarpis (dienos) | `identity.twoFactorGraceDays` | CC6.1 |
| Seanso neveiklumo riba (minutės) | `session.idleMinutes` | CC6.1 |
| Seanso trukmė (valandos) | `session.absoluteHours` | CC6.1 |
| API žetono maksimumas (dienos) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API žetonai turi turėti galiojimo pabaigą | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Agento leidimo maksimumas (dienos) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Prijungtiems DI neleidžiama prašyti ištrinti originalų | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Darbo be priežiūros laikotarpio maksimumas (valandos) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Privalomi saugumo laiškai | `notice.mandatorySecurityMails` | CC7.2 |
| Pakvietimų domenai | `membership.inviteDomains` | CC6.2 |
| Duomenų saugyklos neveiklumo užrakto maksimumas (minutės) | `config.maxIdleLockMinutes` | CC6.1 |
| Patvirtinimo lango maksimumas (minutės) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Leisti rizikingai | `config.dangerousAllow` | CC6.3, CC8.1 |
| Pakviesti iš naujo pakeitus raktą | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Papildomo patvirtinimo minimumas | `config.stepupMinimum` | CC6.1 |
| Išjungti DI režimai | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH leidimo terminas (dienos) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Saugyklos perėmimas kitos organizacijos | `repository.takeover` | CC6.2, CC6.3 |
| Atviriausia programos kopijos paleidimo būsena | `exposure.copiesStart` | CC6.1, CC6.6 |
| Automatiškai uždaryti kiekvieną programą dėl kritinės spragos | `exposure.autoClose` | CC6.6, CC7.3 |
| Atviriausia programos būsena (dar nesiūloma) | `exposure.appState` | CC6.6 |
| Atrakinimui reikalauti prieigos rakto | `config.requirePasskey` | CC6.1 |
| Atskiras tvirtinimo raktas | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Komandų izoliacija | `config.teamIsolation` | CC6.1, CC6.3 |
| Saugumo kontaktas | `notice.securityContact` | CC7.3 |

## Susiję puslapiai

- [Atitikties apžvalga](/lt/docs/legal-overview)
- [Saugumo modelis](/lt/docs/security-model)
- [Saugyklos](/lt/docs/repositories)
