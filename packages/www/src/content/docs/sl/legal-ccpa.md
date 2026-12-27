---
title: "Skladnost s CCPA"
description: "Kako model lastnega gostovanja Rediacc ustreza zahtevam zakona California Consumer Privacy Act za varstvo podatkov potrošnikov."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: sl
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) je zakon zvezne države, ki potrošnikom v Kaliforniji daje pravice glede njihovih osebnih podatkov, med njimi pravico vedeti, kateri podatki se zbirajo, pravico do njihovega izbrisa in pravico do ugovora zoper njihovo prodajo.

Vir: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Pregled pravic potrošnikov

CCPA se osredotoča na pravice potrošnikov glede osebnih podatkov. Rediacc je orodje z lastnim gostovanjem, uvedeno na vaši infrastrukturi, in ne storitev tretje osebe, ki bi zbirala ali prodajala podatke potrošnikov. Spodnja tabela kaže, kako Rediacc podpira skladnost vaše organizacije s pravicami iz CCPA.

| Pravica po CCPA | Zahteva | Zmožnost Rediacc |
|-----------|-------------|-------------------|
| Pravica do seznanitve (1798.100) | Razkrivanje kategorij in namenov zbranih podatkov | Revizijski dnevniki beležijo vse operacije s podatki. Lastno gostovanje: vaša organizacija ohrani popoln pregled nad tem, kateri podatki so v posameznem repozitoriju. |
| Pravica do izbrisa (1798.105) | Izbris osebnih podatkov potrošnika na zahtevo | `rdc repo delete` ustavi aplikacijo in po vsaj 7 dneh odstrani njen šifrirani nosilec. Za izbris brez tega čakanja oseba pri terminalu doda `--now`. Izbrisan fork se odstrani takoj. [Izbris](/sl/docs/legal-gdpr#erasure) navaja kopije, ki ostanejo, dokler zanje ne poskrbite. |
| Pravica do ugovora (1798.120) | Brez prodaje ali posredovanja osebnih podatkov | Podatki repozitorijev ostanejo na strežnikih stranke. Rediacc jih prejme samo kot šifrirane varnostne kopije, če stranka uporablja njegovo gostovano shrambo varnostnih kopij, in kot tisto, kar prebereta gostovana ukazna storitev in klepet z UI, če ju stranka uporablja. Rediacc ne prodaja osebnih podatkov. Shramba konfiguracij se šifrira pri odjemalcu, zato je njen strežnik ne more brati. |
| Varnost podatkov (1798.150) | Uvedba razumnih varnostnih ukrepov | Šifriranje AES-256 v mirovanju za vsak repozitorij, izolacija omrežja, dostop samo prek SSH, izolirani demoni Docker, revizijsko beleženje. Shramba konfiguracij se šifrira pri odjemalcu. |

## Status ponudnika storitev

Rediacc nima dostopa do podatkov potrošnikov v repozitorijih stranke, razen do tistega, kar [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI prebereta, kadar ju stranka uporablja. Rediacc upravlja ekipa IT stranke na strankini lastni infrastrukturi. Podjetje Rediacc pa prejme podatke o uporabniškem računu, podatke o licencah in telemetrijo, kot navaja [Politika zasebnosti](/sl/privacy-policy), ter šifrirane konfiguracije in varnostne kopije, če stranka uporablja njegovo gostovano shrambo. Posledice:

- Brez gostovane ukazne storitve in klepeta z UI Rediacc ne obdeluje podatkov repozitorijev na strojih stranke
- Za gostovane storitve, kot so shramba konfiguracij in varnostnih kopij, gostovana ukazna storitev in klepet z UI, velja [Pogodba o obdelavi podatkov](/sl/data-processing-agreement)
- Vaše obveznosti po CCPA veljajo med vašo organizacijo in vašimi potrošniki

## Popis podatkov

Vsak repozitorij Rediacc je ločena, šifrirana enota podatkov z enoličnim GUID. Natančno lahko popišete, kateri podatki so kje:

- `rdc machine status <machine> --repositories` izpiše vse repozitorije na stroju z velikostjo in stanjem priklopa
- Vsak repozitorij je izoliran na ravni datotečnega sistema, omrežja in vsebnikov
- Razmerja med forki se beležijo, zato lahko prepoznate vse kopije nabora podatkov

CCPA zahteva popis podatkovnih tokov. Model repozitorijev Rediacc ga zagotavlja: vsak nabor podatkov ima en GUID, nabore je mogoče izpisati po strojih, izvor forkov pa je zabeležen.
