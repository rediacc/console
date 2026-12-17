---
title: "SOC 2 vastavus"
description: "Kuidas Rediacci auditilogi, muudatuste töövoog ja ligipääsukontrollid toetavad SOC 2 usaldusteenuste kriteeriumide tõendeid."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: et
sourceHash: "4bcfe05f407bf004"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

SOC 2 on AICPA kinnitusraamistik. Audiitor testib, kas organisatsiooni kontrollid toimivad viie usaldusteenuste kriteeriumi vastu: turvalisus, saadavus, töötlemise terviklikkus, konfidentsiaalsus ja privaatsus. Viide: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediaccil pole isehostitud tööriistale SOC 2 aruannet ja see ei saa organisatsiooni vastavaks teha. See pakub tehnilisi kontrolle ja tõendeid, millest audiitor saab valimi võtta.

## Kriteeriumide vastendus

| Kriteeriumid | Rediacci võimekus |
|----------|--------------------|
| Turvalisus (CC6) | Hoidlapõhine krüptimine puhkeolekus, SSH-võtmega ligipääs masinatele, üks Dockeri deemon ja võrk hoidla kohta. Mandaadid jäävad operaatori kohalikku konfiguratsiooni. |
| Saadavus (A1) | Krüptitud varukoopiad käskudega `rdc repo push` ja `rdc repo pull` ning hargnemised tagasipööramiseks. Vaata [Varunduse sihtkohad](/et/docs/backup-destinations). |
| Töötlemise terviklikkus (PI1) | Rediaccfile'i konksud `up` ja `down` teevad juurutused korratavaks. `rdc repo admin validate` kontrollib hoidla terviklikkust. |
| Konfidentsiaalsus (C1) | Hoidlapõhine krüptimine ja eraldatus. Konfiguratsioonisalv on kliendis krüptitud ja server hoiab ainult šifritesti. |
| Privaatsus (P1-P8) | Hoidla andmed jäävad kliendi masinatesse. Krüptimismandaadid jäävad kliendile. |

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

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Turvamudel](/et/docs/security-model)
- [Repositooriumid](/et/docs/repositories)
