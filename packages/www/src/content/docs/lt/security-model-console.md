---
title: "Saugumo modelis: konsolė, įrenginiai ir naršyklė"
description: "Kaip komandų paslauga, įrenginių leidimai ir naršyklė saugo paslaptis ir ko negali sustabdyti joks sprendimas."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: lt
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Saugumo modelis: konsolė, įrenginiai ir naršyklė

Šiame puslapyje aprašyta, kas apsaugo iš žiniatinklio konsolės paleistą komandą, kaip žmonės pasiekia įrenginius ir ką saugo naršyklė. Platesnis modelis aprašytas puslapyje [Saugumo modelis](/lt/docs/security-model).

## Komandų paslauga

Komandų paslauga vykdo [žiniatinklio konsolės](/lt/docs/web-console) komandas ([Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor)).

- Prieš ką nors paslaugai užšifruodama, naršyklė patikrina jos pasirašytą raktą, prisegtą žiniatinklio programoje ir CLI.
- Tai, ką užšifruoja naršyklė, susiejama su seansu, organizacija ir tikslu.
- Seansai baigiasi po 30 minučių neveiklumo ir daugiausia po 8 valandų.
- Kiekviena komanda ir jos išvestis tarp naršyklės ir komandų paslaugos keliauja užšifruotos, todėl tarp jų esantis paskyrų serveris perduoda tik šifruotą tekstą.
- [Kitame skyriuje](#what-the-hosted-command-service-opens-and-for-how-long) nurodyta, ką atveria debesijos komandų paslauga.
- Įrenginys be užfiksuotos serverio tapatybės atmetamas, kol administratorius ją vieną kartą užfiksuoja: nuskaito ir patvirtina.

## Ką atveria debesijos komandų paslauga ir kiek laikui

Konfigūracija saugoma užšifruota, atskiromis dalimis. Naršyklė arba `rdc` perduoda debesijos komandų paslaugai tų dalių, kurias atveria konkreti veikla, raktus, užšifruotus šiai paslaugai. Paslauga šias dalis atveria savo darbinėje atmintyje. Kol jos atvertos, paslaugos viduje jas galima perskaityti. Debesijos komandų paslauga niekada negauna organizacijos rakto.

| Veikla | Ką atveria paslauga | Iki kada |
|---|---|---|
| Komanda įrenginyje ar saugykloje | Tas įrenginys ar saugykla ir tai, nuo ko ji priklauso, kartu su tarp jų esančių saugyklų prisijungimo duomenimis ir paslaptimis. Visada taip pat pagrindinės dalys: paskyros įrašas, numatytosios reikšmės, konfigūracijos SSH raktas, infrastruktūros nustatymai ir būsenos dalis (tinklų ID, joje gali būti ir sertifikatų duomenų) ir kopijų, kurias rdc paliko įrenginiuose, sąrašas | Iki komandos ir kiekvieno darbo, kurio eigą ji stebi, pabaigos |
| Komanda, kurioje nenurodytas joks įrenginys ar saugykla, pavyzdžiui, `repo list` visuose įrenginiuose | Visi įrenginiai, visos saugyklos su jų paslaptimis, duomenų talpyklos, klasteriai, atsarginio kopijavimo planai, debesijos teikėjų prieigos raktai (tokens) ir pagrindinės dalys. Ne Cloudflare DNS prieigos raktas ir ne DI tiekėjų raktai | Iki to paties momento |
| Komanda pačiai konfigūracijai, pavyzdžiui, `config show` ar `config set` | Visa konfigūracija, įskaitant visų DI tiekėjų raktus. Kelios iš šių komandų atveria mažiau. `backup store key set` ir `backup store key remove` atveria tik nurodytos duomenų saugyklos raktą | Iki to paties momento |
| DI pokalbis | Visa konfigūracija, su kuria dirba pokalbis: SSH raktai, visų saugyklų prisijungimo duomenys ir paslaptys, debesijos teikėjų prieigos raktai (tokens) ir Cloudflare DNS prieigos raktas. Ištrintų saugyklų įrašas lieka naršyklėje. Ten lieka ir raktai, kuriais galima trinti paties kliento atsarginių kopijų duomenų saugyklose. Iš DI tiekėjų raktų tik naudojamas, o su Rediacc teikiamu modeliu nė vienas | Iki atsakymo ir kiekvieno jo pradėto darbo bei foninės užduoties pabaigos |
| DI tiekėjo patikra, modelių sąrašas ir įvestis balsu | Tik šis tiekėjas: jo raktas, adresas ir nustatymai | Iki atsakymo pabaigos |
| Suplanuotas vykdymas, darbo be priežiūros laikotarpis arba įrenginio raktas | Patvirtinti įrenginiai ir saugyklos bei pagrindinės dalys. Jokių debesijos teikėjų prieigos raktų (tokens) ir jokių DI tiekėjų raktų | Iki vykdymo pabaigos. Vykdoma užduotis po laikotarpio gali būti tęsiama, jei taip pasirenka laikotarpį pradėjęs asmuo, bet niekada pasibaigus patvirtinimo galiojimui |
| Per nuotolinį MCP prisijungęs DI | Leidime nurodyti įrenginiai ir saugyklos su jų paslaptimis (visi, jei leidimas nenustato ribos) ir pagrindinės dalys. Jokių debesijos teikėjų prieigos raktų (tokens) ir jokių DI tiekėjų raktų | Iki leidimo pabaigos arba kol jį pakeis naujesnė versija ar paslauga pereis į miego būseną. Dalys lieka atvertos tarp iškvietimų |
| Jūsų pačių vykdoma komandų paslauga arba `rdc` be `--proxy` | Debesijos komandų paslauga nenaudojama ir nieko neatveria. Rediacc negauna jokių skaitomų konfigūracijos raktų ar paslapčių | Netaikoma |

- Kai kurios komandos atveria daugiau nei jose nurodytą įrenginį, duomenų talpyklą ar klasterį, nes palygina jį su likusia konfigūracija:
  - Visos saugyklos su jų paslaptimis: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Dar laikomos ištrintos saugyklos: `machine prune`, `repo deleted list`, `repo delete --purge-backups` ir `repo undelete`, kuri vieną iš jų sugrąžina
  - Visi įrenginiai: `cluster create`, `cluster scale`, `cluster destroy`
  - Visos duomenų talpyklos: `datastore delete`, `config reconcile`, `cluster destroy`
  - Cloudflare DNS prieigos raktas: `cluster create`, `cluster destroy`, `machine infra push`
- Paslauga taip pat gauna raktus, kurie atveria konfigūracijos ir organizacijos politiką, ir vieną, kuriuo patikrinama, kuris žingsnis buvo patvirtintas. Nė vienas iš jų neatveria kitos konfigūracijos dalies.
- Paslauga neturi rakto, kuriuo galėtų įrašyti konfigūraciją. Ji grąžina kiekvieną pakeitimą, o naršyklė arba `rdc` jį patikrina ir įrašo. Pakeitimas per nuotolinį MCP laukia užšifruotas, kol žmogus jį patvirtins naršyklėje.
- Per debesijos komandų paslaugą sukurta saugykla savo raktą gauna ten; paslauga grąžina jį užšifruotą ir nesaugo kopijos.
- Patvirtinimo laukiantis DI pokalbis nieko nelaiko, nebent dar vykdomas jo pradėtas darbas. Laukianti foninė užduotis laiko konfigūraciją iki savo pabaigos.
- Komandos pokalbis neatveria bendros organizacijos konfigūracijos, išskyrus vieną DI tiekėją, kurį pokalbis iš jos naudoja.
- Praėjus lentelėje nurodytam laikui, atvertomis dalimis niekas nebesinaudoja. Tą akimirką atmintis neperrašoma.
- Kai kurios komandos, kol jungiasi, įrašo vieną SSH raktą į laikinąjį failą, o paskui tą failą ištrina.
- Nė vienas konteineris neaptarnauja dviejų organizacijų.
- Suplanuoto vykdymo patvirtinimas guli užšifruotas paskyrų serveryje, kol baigs galioti.
- Su `--proxy` `rdc` dirba per komandų paslaugą, į kurią jis nukreiptas, debesijos ar jūsų pačių vykdomą.

Šis skyrius yra apie konfigūraciją. [Privatumo politikoje](/lt/privacy-policy) nurodyta, kuriuos pokalbius, komandų rezultatus ir veiklos ataskaitas tvarko Rediacc.

## Prieiga prie įrenginių

Žmonės įrenginius pasiekia su trumpalaikiais įrenginių leidimais: maždaug 8 valandas galiojančiais SSH sertifikatais, išduodamais pagal įgaliojimą, kurį turi administratoriai. Pašalintas narys prieigą prie įrenginių praranda pasibaigus leidimui arba iškart per avarinį atjungimą.

## Naršyklėje

- Organizacijos raktas lieka viename foniniame darbiniame procese (worker), ir jo eksportuoti negalima.
- Puslapiuose paslaptys rodomos užmaskuotos, o atskleidžiama po vieną reikšmę, 2 minutėms.
- Griežta turinio saugumo politika leidžia scenarijus tik iš pačios žiniatinklio programos kilmės (origin).

## Ko negali sustabdyti joks sprendimas

- Kūrėjo įrankių paties žmogaus atrakintoje naršyklėje.
- Puslapyje veikiančio scenarijaus, kol puslapis atrakintas.
- Kenkėjiškos žiniatinklio programos, kurią pateikia nepatikimas serveris.
- Naršyklės plėtinių, turinčių prieigą prie puslapio.

## Susiję puslapiai

- [Saugumo modelis](/lt/docs/security-model)
- [Žiniatinklio konsolė](/lt/docs/web-console)
- [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor)
