---
title: "Atitiktis ISO 27001"
description: "Kaip Rediacc siejasi su ISO 27001 A priedo kontrolės priemonėmis: turto valdymu, kriptografija, atsarginėmis kopijomis, įvykių registravimu ir tinklo saugumu."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: lt
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 yra tarptautinis informacijos saugumo valdymo sistemų (ISMS) standartas. Nuoroda: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc yra vienas iš ISMS techninių priemonių komponentų. Jis apima ne visas kontrolės priemones ir organizacijos nesertifikuoja. Lentelėje nurodytos priemonės, kurias jis padeda įgyvendinti.

## Sąsaja su A priedu

2022 m. leidime A priedo kontrolės priemonės suskirstytos į organizacines, žmonių, fizines ir technologines. Toliau esantys pavadinimai nurodo kontrolės priemonės temą.

| Kontrolės priemonės tema | Rediacc galimybė |
|---------------|--------------------|
| Turto inventorius | Kiekviena saugykla turi unikalų GUID. `rdc machine status <machine> --repositories` išvardija įrenginio saugyklas. |
| Kriptografija | Kiekviena saugykla ramybės būsenoje šifruojama atskiru raktu. Nuotolinės operacijos vykdomos per SSH. Konfigūracijų duomenų saugykla šifruojama kliento pusėje. |
| Prieigos kontrolė | SSH raktai, API žetonai, susieti su IP adresu ir apriboti komanda, pasirenkamas dviejų veiksnių autentifikavimas. |
| Atsarginės kopijos | `rdc repo push` ir `rdc repo pull` į šifruotas paskirties vietas. `rdc repo admin validate` tikrina vientisumą. Žr. [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations). |
| Įvykių registravimas ir stebėjimas | Audito žurnale fiksuojamas autentifikavimas, API žetonai, konfigūracijų duomenų saugykla, licencijavimas ir įrenginių operacijos. `rdc machine status` rodo įrenginio būklę. |
| Tinklo saugumas | Kiekviena saugykla turi atskirą Docker demoną ir tinklą, todėl saugyklos tarpusavyje nebendrauja. |
| Saugus kūrimas | Atšakos suteikia bandomąsias aplinkas, atitinkančias gamybinę. Neišvalytoje atšakoje tebėra gamybiniai duomenys. |

## Turto valdymas

Kiekviena saugykla yra atskiras turto vienetas:

- Sukuriant jai priskiriamas GUID.
- `rdc machine status <machine> --repositories` rodo kiekvieno įrenginio saugyklas.
- Atšakų ryšiai parodo, iš kur kilo klonuota aplinka.

## Pakeitimų valdymas

Darbo su atšakomis eiga tinka pakeitimų procesui:

1. **Atšaka.** `rdc repo fork` nukopijuoja gamybinę saugyklą.
2. **Bandymas.** Pritaikykite ir patikrinkite pakeitimą atšakoje.
3. **Pavertimas pagrindine.** `rdc repo promote` gamybinę saugyklą pakeičia atšaka.
4. **Auditas.** Audito žurnale kiekviena operacija įrašoma su laiko žyma ir vykdytojo tapatybe.

Audito žurnalas rodo, kas buvo padaryta, bet ne tai, ar pakeitimas buvo patvirtintas. Patvirtinimas lieka pačios organizacijos procese.

## Stebėjimas

- Audito žurnalo eksportas padeda atlikti periodines saugumo peržiūras.
- `rdc machine status <machine> --system` rodo įrenginio būklę.
- `rdc repo admin validate` patikrina saugyklos vientisumą po netikėto išsijungimo ar atsarginės kopijos.

## Organizacijos saugumo nustatymai
Savininkai ir administratoriai šias priemones visai organizacijai nustato portalo puslapyje „Org. saugumas“. Atitikties eksporte tame puslapyje kiekvienas nustatymas pateikiamas su dabartine reikšme, reikšme kiekviename saugumo lygyje ir toliau nurodytomis A priedo priemonėmis, todėl auditorius gali atrankiniu būdu palyginti eksportą su šia lentele. Žr. [Organizacijos saugumas](/lt/docs/organization-security).

| Nustatymas | Eksporto raktas | A priedo priemonės |
|---|---|---|
| Reikalauti dviejų veiksnių autentifikavimo | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Dviejų veiksnių autentifikavimo lengvatinis laikotarpis (dienos) | `identity.twoFactorGraceDays` | A.8.5 |
| Seanso neveiklumo riba (minutės) | `session.idleMinutes` | A.8.5 |
| Seanso trukmė (valandos) | `session.absoluteHours` | A.8.5 |
| API žetono maksimumas (dienos) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API žetonai turi turėti galiojimo pabaigą | `token.apiExpiryRequired` | A.5.18 |
| Agento leidimo maksimumas (dienos) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Prijungtiems DI neleidžiama prašyti ištrinti originalų | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Darbo be priežiūros laikotarpio maksimumas (valandos) | `console.unattendedMaxHours` | A.8.2 |
| Privalomi saugumo laiškai | `notice.mandatorySecurityMails` | A.8.15 |
| Pakvietimų domenai | `membership.inviteDomains` | A.5.16 |
| Duomenų saugyklos neveiklumo užrakto maksimumas (minutės) | `config.maxIdleLockMinutes` | A.8.5 |
| Patvirtinimo lango maksimumas (minutės) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Leisti rizikingai | `config.dangerousAllow` | A.8.2 |
| Pakviesti iš naujo pakeitus raktą | `config.reinviteAfterKeyChange` | A.5.18 |
| Papildomo patvirtinimo minimumas | `config.stepupMinimum` | A.5.17, A.8.5 |
| Išjungti DI režimai | `console.aiModesDisabled` | A.8.2 |
| SSH leidimo terminas (dienos) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Saugyklos perėmimas kitos organizacijos | `repository.takeover` | A.5.15, A.5.18 |
| Atviriausia programos kopijos paleidimo būsena | `exposure.copiesStart` | A.5.15 |
| Automatiškai uždaryti kiekvieną programą dėl kritinės spragos | `exposure.autoClose` | A.8.16 |
| Atviriausia programos būsena (dar nesiūloma) | `exposure.appState` | A.5.15 |
| Atrakinimui reikalauti prieigos rakto | `config.requirePasskey` | A.8.5 |
| Atskiras tvirtinimo raktas | `config.requireSeparateApprovalKey` | A.8.2 |
| Komandų izoliacija | `config.teamIsolation` | A.5.15 |
| Saugumo kontaktas | `notice.securityContact` | A.5.24 |

## Susiję puslapiai

- [Atitikties apžvalga](/lt/docs/legal-overview)
- [Architektūra](/lt/docs/architecture)
- [Saugyklos](/lt/docs/repositories)
