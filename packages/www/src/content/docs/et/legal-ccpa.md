---
title: "CCPA vastavus"
description: "Kuidas Rediacc'i ise majutatud mudel rahuldab California tarbijate privaatsusseaduse nõuded tarbijate andmekaitse valdkonnas."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: et
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California tarbijate privaatsusseadus (CCPA) on osariigi seadus, mis annab California tarbijatele õigused nende isikuandmete üle, sealhulgas õiguse teada, milliseid andmeid kogutakse, õiguse need kustutada ning õiguse keelduda nende müümisest.

Viide: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Tarbija õiguste kaardistamine

CCPA keskendub isikuandmetega seotud tarbija õigustele. Rediacc on ise majutatud tööriist, mis on paigaldatud teie infrastruktuurile -- mitte kolmanda osapoole teenus, mis kogub või müüb tarbijate andmeid. Alljärgnev tabel kaardistab CCPA õigused ja selle, kuidas Rediacc toetab teie organisatsiooni vastavust.

| CCPA õigus | Nõue | Rediacc'i võimekus |
|-----------|-------------|-------------------|
| Teabeõigus (1798.100) | Avalikustada kogutavate andmete kategooriad ja eesmärgid | Auditlogi jälgib kõiki andmeoperatsioone. Ise majutatud: teie organisatsioon säilitab täieliku ülevaate sellest, millised andmed igas hoidlas asuvad. |
| Kustutamisõigus (1798.105) | Kustutada tarbija isikuandmed taotluse alusel | `rdc repo delete` peatab rakenduse ja eemaldab selle krüptitud köite kõige varem 7 päeva pärast. Selle hävitamiseks ilma ooteajata lisab inimene terminalis `--now`. Kustutatud hargnemine eemaldatakse kohe. Jaotis [Kustutamine](/et/docs/legal-gdpr#erasure) nimetab koopiad, mis jäävad alles, kuni nendega tegeletakse. |
| Loobumisõigus (1798.120) | Mitte müüa ega jagada isikuandmeid | Hoidlate andmed jäävad teie serveritesse. Rediacc saab neid ainult krüptitud varukoopiatena, kui kasutate selle majutatud varukoopiaruumi, ning sellena, mida majutatud käsuteenus ja AI-vestlus loevad, kui neid kasutate. Rediacc ei müü isikuandmeid. Konfiguratsioonihoidla krüptitakse kliendis, seega ei saa selle server seda lugeda. |
| Andmeturve (1798.150) | Rakendada mõistlikke turvameetmeid | Hoidlapõhine AES-256 krüptimine puhkeolekus, võrgueraldus, ainult SSH-põhine juurdepääs, eraldatud Docker-deemonid, auditeerimine. Konfiguratsioonihoidla on kliendis krüptitud. |

## Teenusepakkuja staatus

Rediaccil ei ole ligipääsu teie hoidlates olevatele tarbijate andmetele, välja arvatud see, mida [majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus loevad, kui neid kasutate. Teie IT-meeskond käitab Rediacci teie enda infrastruktuuril. Ettevõte Rediacc saab siiski kontoandmeid, litsentsiandmeid ja telemeetriat, nagu on kirjas [privaatsuspoliitikas](/et/privacy-policy), ning krüptitud konfiguratsioone ja varukoopiaid, kui kasutate selle majutatud salvestusruumi. Tagajärjed:

- Ilma majutatud käsuteenuse ja AI-vestluseta ei töötle Rediacc kliendi masinates olevaid hoidla andmeid
- Majutatud teenustele, nagu konfiguratsiooni- ja varukoopiaruum, majutatud käsuteenus ja AI-vestlus, kehtib [andmetöötlusleping](/et/data-processing-agreement)
- Teie CCPA kohustused on teie organisatsiooni ja teie tarbijate vahel

## Andmete inventuur

Iga Rediacc'i hoidla on eraldiseisev, krüptitud andmeüksus unikaalse GUID-iga. Saate täpselt inventeerida, millised andmed kus asuvad:

- `rdc machine status <machine> --repositories` loetleb kõik masinasse kuuluvad hoidlad koos suuruse ja ühendamisolekuga
- Iga hoidla on failisüsteemi, võrgu ja konteineri tasemel eraldatud
- Hargi seosed on jälgitavad, nii saate tuvastada kõik andmestiku koopiad

CCPA nõuab andmekaardistamist. Rediacc'i hoidlamudel pakub seda: üks GUID andmestiku kohta, loendatav masinate kaupa, koos hargi päritoluga jälgimisega.
