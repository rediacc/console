---
title: "SOC 2 vastavus"
description: "SOC 2-ga on asi lihtne: audiitorid tahavad tõendeid, et sinu kontrollid toimivad. Rediacc annab sulle logid, muudatuste haldamise jälje ja kõik muu, mida nad küsivad."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: et
sourceHash: "818d033cbf35daab"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

Tean SOC 2-st, sest olen paaril auditoorimiskoosolekul käinud. Audiitorid kasutavad AICPA raamistikku, et kontrollida, kas sinu kontrollid tegelikult toimivad, mitte ainult seda, et sa väidad nende toimivat. Viis usaldusteenuse kriteeriumi: turvalisus, kättesaadavus, töötlemise terviklikkus, konfidentsiaalsus ja privaatsus.

Viide: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2)

## Usaldusteenuse kriteeriumite vastavusmaatriks

| Usaldusprintsiip | Kriteerium | Rediacc võimalus |
|----------------|----------|-------------------|
| **Turvalisus** (CC6) | Loogilised juurdepääsukontrollid, krüptimine | LUKS2 AES-256 puhkeoleku krüptimine. Mandaadid talletatakse ainult operaatori kohalikus konfiguratsioonis (`~/.config/rediacc/`), mitte serveris. SSH-võtmepõhine juurdepääs. Eraldatud Dockeri deemonid hoidla kohta. |
| **Kättesaadavus** (A1) | Süsteemi taastamine ja resilients | `rdc repo push/pull` krüptitud väliskoopiatega SSH, S3, B2, Azure või GDrive'i. CoW-hetktõmmised koheseks tagasipöördumiseks. Hargnemispõhised uuendused nullilähedase seisakuajaga muutuste jaoks. |
| **Töötlemise terviklikkus** (PI1) | Täpne ja täielik töötlemine | Deterministlikud Rediaccfile elutsükli haagid (`up`/`down`) tagavad järjepidevad juurutused. `rdc repo admin validate` kontrollib hoidla terviklikkust ja varukoopia seisundit pärast ootamatuid seisakuid või varundamistoiminguid. |
| **Konfidentsiaalsus** (C1) | Andmete kaitse volitamata juurdepääsu eest | Hoidlapõhine krüptimine unikaalsete LUKS-mandaatidega. Võrgueraldus iptablesi, eraldi Dockeri deemonite ja loopback-IP-alamvõrkude kaudu. Eri hoidlate konteinerid ei näe üksteist. Zero-knowledge konfiguratsioonihoidla krüpteerib konfiguratsioonid kliendipoolselt enne üleslaadimist. Server talletab ainult läbipaistmatuid plokke, mida ta ei saa dekrüpteerida. |
| **Privaatsus** (P1-P8) | Isikuandmete käitlemine | Isehostitud: toimingute ajal andmeid välja ei liigu. Auditijälg kõigi andmetele ligipääsude kohta. Krüpteerimisvõtmete haldus on kliendi kontrolli all. Konfiguratsioonihoidla võtmed jäävad liikmete kätte: server ei hoia organisatsiooni võtit ega saa konfiguratsioone dekrüpteerida. |

## Auditijälg

Rediacc logib 70+ erinevat sündmusetüüpi - kasutajatoimingud, süsteemimuutused, konfiguratsiooniotsustused, juurdepääsukontroli muudatused, turvalisussündmused, hargnemisteoperatsioonid, auditijäljed. Tea, et see kuulob palju, kuid audiitorid tahavad just neid näha.

- **Autentimine**: sisselogimine, väljalogimine, paroolimuutused, 2FA lubamine/keelamine, seansi tühistamine
- **Autoriseerimine**: API-tokeni loomine/tühistamine, rolli muutused, meeskonna liikmelisus
- **Konfiguratsioon**: konfiguratsioonihoidla tõukamine/tõmbamine, liikmete haldus, juurdepääsutõrked (IP-mittevastavus, SDK keelatud)
- **Litsentsimine**: hoidla litsentsi väljastamine, masina pesa jälgimine, tellimuse muutused
- **Masina toimingud**: hoidla loomine/käivitamine/peatamine/kustutamine, hargnemine, varukoopia tõukamine/tõmbamine, faili sünkroonimine, terminaliseanssid

Neid logisid saad kahel viisil. Haldusarmatuurlaud kasutaja-, meeskonna- ja kuupäevafiltreerimisega. Portaali tegevusleht organisatsiooniadministraatoritele tüübi- ja kuupäevafiltreerimisega, koos JSON-ekspordiga, mida saad paigutada oma tööriistadesse. Masina toimingud logitakse ka sinu süsteemilogidesse, nii et sul on kaitses sügavus.

## Muudatuste haldus

Hargid muudavad muudatuste halduse auditeeritavaks. Hargnedes tootmisest saad tegeoleku koopia. Testi seda. Vaata seda üle. Edenda seda või visata minema. Iga samm ajatemplega ja isikuga seotud. Just seda tahavad audiitorid näha - ei anonüümseid muudatusi.

1. Tootmishoidla hargnemine (`rdc repo fork`)
2. Muudatuste rakendamine ja testimine harul
3. Haru iseseisev valideerimine
4. Haru edendamine tootmisse (`rdc repo promote`)

Iga samm logitakse koos ajatemplite ja toimija tuvastusega.

## Juurdepääsukontroll

- **Masina juurdepääs**: ainult SSH-võtme autentimine. Paroolipõhist SSH-d pole.
- **API-tokenid**: piiratud õigused, valikuline IP-sidumine, automaatne tühistamine meeskonnast eemaldamisel.
- **Hoidla eraldus**: igal hoidlal on oma Dockeri deemoni sokkel. Juurdepääs ühele hoidlale ei anna juurdepääsu teisele samal masinal.
- **Konfiguratsioonihoidla tokenid**: Ühekordsed pöörlevad tokenid, mis seotakse esimesel kasutusel IP-ga, aeguvad 7 päeva pärast ja millel on samaaegsuse jaoks 3 päringu armuaken. Liikmete ligipääsu hallatakse X25519 võtmevahetusega koos kohese tühistamisega.
