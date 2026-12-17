---
title: "HIPAA vastavus"
description: "Kuidas Rediacci krüptimise ja eraldatuse arhitektuur vastab HIPAA kaitsemeetmete nõuetele terviseandmete kaitsel."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: et
sourceHash: "a1ff1efe4a4013c1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Health Insurance Portability and Accountability Act (HIPAA) seab USA standardid patsientide terviseandmete (PHI) kaitseks, mida hoiavad hõlmatud üksused ja nende ärikaaslased. Täistekst: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc pakub tehnilisi kaitsemeetmeid. HIPAA vastavus vajab ka poliitikaid, riskianalüüsi, koolitust ja lepinguid, mida ükski tarkvara ei paku.

## Tehnilised kaitsemeetmed

| Nõue | Viide | Rediacci võimekus |
|-------------|-----------|--------------------|
| Ligipääsukontroll | 45 CFR 164.312(a) | SSH-võtmega autentimine, IP-ga seotud ulatatud API tokenid, hoidlatevaheline eraldatus. |
| Auditikontrollid | 45 CFR 164.312(b) | Auditilogi katab autentimise, API tokenid, konfiguratsioonisalve, litsentsimise ja masinatoimingud, kasutaja- ja meeskonnapõhise ülevaatuse ning JSON-ekspordiga. |
| Terviklikkus | 45 CFR 164.312(c) | Hargnemised säilitavad enne muudatust originaalandmete koopia. `rdc repo admin validate` kontrollib krüpteeritud hoidlat, selle failisüsteemi ja konfiguratsiooni. |
| Krüptimine | 45 CFR 164.312(a)(2)(iv) | Iga hoidla on puhkeolekus krüptitud oma võtmega. Konfiguratsioonisalv on kliendis krüptitud. |
| Edastuse turvalisus | 45 CFR 164.312(e) | Kaugtoimingud töötavad SSH kaudu ja varukoopiad edastavad krüptitud köiteid. |

## Haldus- ja füüsilised kaitsemeetmed

| Nõue | Rediacci võimekus |
|-------------|--------------------|
| Töötajate ligipääs | Ulatatud API tokenid ja meeskonnapõhine ligipääs, tokenid tühistatakse meeskonnast eemaldamisel. |
| Turvaintsidendid | Auditilogi salvestab, kes mida tegi, hõlmatud toimingute puhul. Tasulistel plaanidel lisavad voogkirjed ja uurimise ajajoon tõendeid, näidates mahtu ja sihtkohta, mitte sisu. HIPAA-spetsiifilist aruannet ei genereerita. |
| Tegevuse jätkuvuse planeerimine | Krüptitud mitme sihtkohaga varukoopia käskudega `rdc repo push` ja `rdc repo pull` ning hargnemised taastamiseks. |
| Rajatise ja seadmete turvalisus | Masinaid kontrollib klient. Lahtihaagitud hoidla on krüptitud köide, mis on ilma mandaatideta loetamatu. |

## Ärikaaslase lepingud

Rediacci tarkvara töötab kliendi infrastruktuuril ja hoidla andmed ei läbi Rediacci süsteeme. BAA on tavaliselt vajalik infrastruktuuripakkujaga, näiteks pilve- või kolokatsioonihostiga.

Valikuline konfiguratsioonisalv sünkroonib kliendis krüptitud konfiguratsioone Rediacci serverite kaudu, mis ei saa neid dekrüptida. See, kas Rediacci kontoteenus vajab BAA-d, sõltub sellest, mida organisatsioon seal hoiab. Hoia PHI konfiguratsioonikirjetest, hoidlate nimedest ja siltidest väljas ning kinnita seisukoht juristiga.

## Arenduskoopiad

PHI hoidla hargnemine sisaldab PHI-d. Rediaccfile'i konksud `up()` saavad pärast hargnemist käivitada organisatsiooni enda skripte PHI ja tokenite eemaldamiseks. Rediacc ei depersonaliseeri andmeid ise, seega kontrolli tulemust enne, kui arendajad koopiat kasutavad.

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Turvamudel](/et/docs/security-model)
