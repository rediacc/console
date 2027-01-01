---
title: "Artikkel 21(2)(d) on tarnija küsimus. Ise majutamine teeb vastuse lühemaks."
description: "NIS2 artikkel 21(2)(d) paneb iga andmeteel oleva tarnija tarnijate registrisse. Kui varukoopiad ja koopiad töötavad kliendi enda serverites ja võti jääb kliendile, jääb register lühemaks ja rasked küsimused lihtsamaks."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: et
audience: "CISO-d ja hankejuhid NIS2 oluliste või tähtsate üksuste juures, kes uuendavad varundus-, avariitaaste- või andmetöötluslepinguid."
readerProblem: "Iga andmeteel olev SaaS-tarnija lisab tarnijate registrisse neli kirjet, mida ostja peab hindama, jälgima ja vajadusel asendama."
benefit: "Varundus, taaste ja tootmiskoopiad, mis töötavad kliendi enda serverites ning mille krüpteerimisvõti on kliendi käes, nii et tarkvaratarnija on litsentsikirje, mitte andmetöötleja."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
sourceHash: "73c45bc6de08dde5"
sourceCommit: "ba89aed61ae17a5a809f928bf9a9d4416d45f863"
translatedFrom: en
---

> **Lühidalt.** NIS2 artikkel 21(2)(d) teeb andmeteel olevatest tarnijatest juhatuse tasandi küsimuse ja enamik varunduslahendusi paneb tarnijate registrisse korraga neli kirjet. Kui andmetasand töötab kliendi enda serverites ja võti on kliendi käes, kaob tarkvaratarnija andmeteelt ja register kahaneb.
>
> - **Kellele:** CISO-d ja hankejuhid, kes peavad uuesti läbirääkimisi varundus-, avariitaaste- või andmetöötluslepingute üle.
> - **Probleem:** SaaS-varundustarnija toob registrisse oma rakenduse, oma pilve, oma võtmehalduse ja oma alamtöötlejad, kuid ostja saab läbi rääkida ainult ühe lepingu üle.
> - **Tulemus:** tarnijasuhe muutub tarkvaralitsentsiks. Serveripakkuja jääb registrisse, nagu ta juba oli.
> - **Üks number:** allolevas näidisregistris muutub varundusosa ühest kriitilisest nelja alamtöötlejaga tarnijast üheks kriitiliseks IaaS-kirjeks ja üheks mittekriitiliseks litsentsiks.

## Probleem

2020. aastal murti sisse Blackbaudi, mittetulundusühingutele ja koolidele mõeldud SaaS-pakkuja, varunduskeskkonda. Üle 13 000 kliendiorganisatsiooni teavitati tagantjärele. Järgnenud kokkulepete hulgas olid 49,5 miljonit dollarit osariikide peaprokuröridele ja 3 miljoni dollari suurune SEC-i trahv eksitava avalikustamise eest. Igal neist klientidest oli andmetöötlusleping, paljud olid lugenud SOC 2 aruannet ja paljudel oli tarnija riskiregistris koos taseme ja vastutajaga. Miski sellest ei peatanud ahelreaktsiooni, sest andmed asusid piiri tarnija poolel.

### Mida 21(2)(d) nõuab

Direktiiv nõuab üksustelt meetmeid, mis hõlmavad „(d) tarneahela turvalisust, sealhulgas turvalisusega seotud aspekte, mis puudutavad iga üksuse ja tema otseste tarnijate või teenuseosutajate vahelisi suhteid".

Ostja jaoks on olulised kaks punkti. Esiteks lasub kohustus üksusel, mitte tarnijal: tarnija ISO 27001 või SOC 2 on sisend riskihindamisse, mitte selle asendus. Teiseks on oodatav praktika lepingust laiem. Komisjoni rakendusmäärus (EL) 2024/2690 kirjeldab IKT-tarnijate registrit, mis on liigitatud kriitilisuse järgi, mille puhul hinnatakse riski toimingutele ja andmetele ning mida hinnatakse kindla sagedusega uuesti, sealhulgas tarnijate endi tarnijaid. Praktikas peab iga tarnija, kellel on loogiline ligipääs tootmisandmetele, olema loetletud, hinnatud, jälgitud ja asendatav. „Asendatav" on koht, kus enamik lahendusi murdub.

### Neli kihti ühe SaaS-lepingu taga

Kui SaaS-varundustoode kirjutab ühe kirje, puudutab seda neli kihti:

1. **Tarnija rakendus.** Kood, mis andmed vastu võtab ja suunab, ning mida tarnija käitab ja paikab.
2. **Tarnija pilv.** Hüperskaleri piirkond või andmekeskus, kus see töötab, sageli alamtöötlejalepingu alusel.
3. **Tarnija võtmehaldus.** Võtmed, mis kaitsevad salvestatud andmeid. Tavaliselt hoiab neid tarnija; „kliendi hallatavad võtmed" asuvad sageli ikkagi pilve-KMS-is, mida tarnija IAM saab välja kutsuda.
4. **Tarnija alamtöötlejad.** CDN, jälgimis-, arveldus- ja tugitööriistad, mis võivad kanda andmeid või nende metaandmeid.

Iga kiht on registrikirje oma intsidentide ajalooga. SaaS-lepingu uuendamine uuendab kõiki nelja ja läbi rääkida saab ainult esimese üle. Kaasaegsed SaaS-varundustooted on võtmete eraldamist parandanud ja pakuvad kõrgematel tasemetel kliendi enda võtmeid (BYOK), kuid nelja kihi kuju on sama: rikkumine mis tahes kihis jõuab korraga iga kliendini, sest iga kliendi andmed on piiri samal poolel.

## Mis muutub

Rediacciga töötab andmetasand serverites, mida klient kontrollib. Käsureatööriist töötab operaatori tööjaamas ja jõuab kliendi enda masinateni SSH kaudu; kliendi serveris olev komponent teeb töö seal. Operaator ei logi kunagi Rediacci infrastruktuuri sisse, et hoidlat varundada, taastada või kopeerida. Arhitektuuri kirjeldab [Arhitektuur](/et/docs/architecture).

Registri jaoks tuleneb sellest kolm asja:

- **Andmeteel pole Rediacci pilve.** Varukoopiad lähevad teise masinasse, mida klient kontrollib, või Rediacci majutatud varundussalvestusse, mis saab ainult krüpteeritud andmeid.
- **Võti jääb kliendile.** Iga hoidla krüpteerimismandaati hoitakse operaatori konfiguratsioonis ja siin kirjeldatud viisil kasutatava käsurea tööriista korral ei saadeta seda kunagi loetaval kujul Rediaccile ([Konfiguratsioonifail](/et/docs/architecture-config)). Võtmehoiustamist ei ole, mis tähendab ka, et Rediacc ei saa kadunud mandaati taastada.
- **Konfiguratsioonisalv ei saa konfiguratsiooni lugeda.** Kui konfiguratsioon sünkroonitakse kontoserveri kaudu, krüpteeritakse see kliendi poolel ja server hoiab andmeid, mida ta avada ei saa ([Konfiguratsioonisalv](/et/docs/config-storage)).

Ise majutavate operaatorite jaoks on suhe Rediacciga tarkvaralitsents, mitte andmetöötlusleping. SaaS-tarnija saab pakkuda kliendi hallatavaid võtmeid; ta ei saa pakkuda lauset „me ei ole andmeteel".

## Kuidas see välja näeb

Näidisrida registrist, kirjutatud muudatuse kuju näitamiseks. Ettevõte, tarnija ja numbrid on välja mõeldud: 280 töötajaga tootja, mis on liigitatud tähtsaks üksuseks.

| Väli | Enne: SaaS-varundus |
|---|---|
| Tarnija | Acme Backup SaaS |
| Tase | Kriitiline |
| Töödeldavad andmed | Tootmisandmebaas, klientide isikuandmed, finantskirjed |
| Alamtöötlejad | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Võtmehaldus | Tarnija hallatav (kliendi võtmed praegusel tasemel puuduvad) |
| Väljumisplaan | „Andmete eksport CSV-na 30 päeva jooksul pärast lõpetamist" |

| Väli | Pärast: ise majutatud IaaS-pakkuja juures |
|---|---|
| Tarnijad | (1) [Rediacc](/et/legal-information), tarkvaralitsents; (2) IaaS-pakkuja |
| Tase | (1) Mittekriitiline, andmetasand puudub; (2) Kriitiline, andmetasand kliendi kontrolli all |
| Töödeldavad andmed | (1) Puuduvad; (2) Krüpteeritud köited, võtmed kliendi käes |
| Alamtöötlejad | (1) Ise majutamisel puuduvad; (2) nagu loetletud IaaS-pakkuja andmetöötluslepingus |
| Võtmehaldus | Klient |
| Väljumisplaan | `rdc repo pull orders --from-machine backup-1` teisest masinast või `rdc backup restore orders@server-1 -m server-1 --as orders-restored` salvestatud hetktõmmisest |

Kriitiline kirje liigub IaaS-pakkujale, suhtele, mida enamik meeskondi juba hindab ja mille jaoks neil on juba andmetöötlusleping olemas. Tarkvaratarnijast saab litsentsikirje.

## Tõendid

- **Andmetee:** ise majutatud seadistuses liiguvad hoidla andmed ainult tööjaama, kliendi serveri ja kliendi varundussihtkoha vahel ([Arhitektuur](/et/docs/architecture)).
- **Võtmehaldus:** hoidlate mandaadid asuvad operaatori konfiguratsioonis; sünkroonitud konfiguratsioonisalv hoiab ainult kliendi poolel krüpteeritud andmeid ([Konfiguratsioonisalv](/et/docs/config-storage)).
- **Artiklite kaupa vastavus:** mida Rediacc iga NIS2 ja DORA artikli puhul katab ja mida mitte, on avalikult kirjas lehel [NIS2 ja DORA](/et/docs/legal-nis2-dora).

## Piirid

Ise majutamine muudab tarnijate nimekirja; see ei kustuta seda.

- **Teised tarnijad jäävad.** Riistvara- või IaaS-pakkuja, hüperviisor, operatsioonisüsteem, konteineriregister ja iga baastõmmis on endiselt registrikirjed.
- **Sertifikaate veel pole.** Rediaccil ei ole täna ISO 27001, SOC 2 ega BSI C5 sertifikaati. Andmetee argument kitsendab seda, mida need sertifikaadid kataksid, kuid ei asenda neid ostjale, kelle jaoks sertifikaat on eeltingimus.
- **GRC jääb meeskonnale.** Rediacc peab `rdc` kaudu tehtud seadistusmuudatuste, keeldumiste ja paljastamiste kohta räsiahelaga kohalikku logi, mida kontrollib `rdc config audit verify` ([Auditilogi](/et/docs/ai-agents-safety-audit)). See ei paku tarnijate registrit, kontrolliraamistikku ega tõendite kogumist; need tulevad endiselt GRC platvormilt.
- **Majutatud valikud on valik.** Meeskonnad, kes valivad Rediacci majutatud varundussalvestuse või majutatud konsooli, lisavad Rediacci selle osa jaoks teenuseosutajana. Majutatud varukoopiad jäävad krüpteerituks. Majutatud konsool [avab konfiguratsiooni osi](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ning käsitleb oma töötamise ajal käske ja nende tulemusi loetaval kujul.
- **Kadunud mandaat on kadunud.** Ilma hoiustamiseta vastutab mandaatide varundamise eest klient.

### Kuus küsimust igale „NIS2-valmis" tarnijale

1. **Kus asub meie salvestatud andmete võti?** „Meie HSM-is" või „KMS-is, mida saame välja kutsuda" paneb tarnija võtmeahelasse.
2. **Kes tarnija juures saaks tehniliselt meie andmeid lugeda, lepingut arvestamata?** Mitte see, kellel on lubatud; vaid see, kes saaks, kui auditilogi on välja lülitatud.
3. **Kas taastet testitakse päris tootmiskoopial või sünteetilistel andmetel?** Viimane testib failide terviklikkust, mitte taastet (vt [pidev tõhusus](/et/blog/nis2-effectiveness-without-theatre)).
4. **Kas auditijälg ütleb, kas tegutses inimene või AI agent?** Agentide tegevus kasvab kiiresti ja logi, mis neid eristada ei suuda, paistab lüngana.
5. **Millistel alamtöötlejatel on loogiline ligipääs, sealhulgas metaandmetele?** Arveldus-, jälgimis- ja tugitööriistad näevad tavaliselt metaandmeid, mis võivad struktuuri lekitada isegi siis, kui sisu on krüpteeritud.
6. **Mis juhtub andmeteega, kui tarnija omandab ELi-väline ostja?** Tänane andmete asukoha lubadus ei ole lubadus kolme aasta pärast.

Tarnija, kes vastab neljale küsimusele kuuest ja nimetab ülejäänud kaks avameelselt, on usaldusväärsem kui see, kes vastab kõigile kuuele enesekindlalt.

## Järgmine samm

Joonistage praeguse varundustarnija neli kihti ja esitage talle need kuus küsimust, seejärel võrrelge tulemust artiklite kaupa koostatud kaardiga lehel [NIS2 ja DORA](/et/docs/legal-nis2-dora). Andmete asukohta käsitleb [Andmesuveräänsus](/et/docs/legal-data-sovereignty) ja kulupoolt postitus [tegelik arve](/et/blog/nis2-the-real-bill).
