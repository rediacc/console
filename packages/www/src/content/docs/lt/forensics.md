---
title: "Ekspertizė: įrodymai iš pažeistos saugyklos"
description: "Įrašykite kiekvienos saugyklos tinklo srautus ir jautrių failų atvėrimus pasirinktu fiksavimo lygiu ir laikykite juos kaip pasirašytus, grandine susietus įrodymus, išliekančius po pažeidimo."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: lt
sourceHash: "a4fb641949a85020"
---

# Ekspertizė

Kai pažeidžiama saugykloje veikianti programinė įranga, ekspertizė atsako į du klausimus: kada paimti duomenys ir kokie. Rediacc negali užtaisyti trečiosios šalies programinės įrangos spragos, todėl įrašo įrodymus, išliekančius po pažeidimo. Įrenginyje veikiantis rinktuvas rašo įrašus už saugyklos ribų, ir jie nusiunčiami į duomenų saugyklą, kurios kliento administratoriai negali keisti. Rediacc debesijoje laikomose paskyrose ši duomenų saugykla planuojama ir dar neprieinama, todėl ten jokie įrašai nesaugomi.

Įrašai įrodo apimtį, paskirties vietą ir laiką, o ne turinį. [Incidento eiga](/lt/docs/incident-response) juos naudoja, o [incidentų ataskaitos](/lt/docs/incident-reports) paverčia juos pasirašytais dokumentais priežiūros institucijai.

## Kas įrašoma

Fiksavimas atliekamas kiekvienai saugyklai atskirai.

| Įrašas | Turinys |
|---|---|
| Tinklo srautas | Laikas, procesas, paskirties adresas ir prievadas, protokolas, išsiųsti ir gauti baitai, DNS vardas, ASN ir šalis, kai žinomi |
| Failo atvėrimas | Laikas, procesas ir kelias, jei kelias yra jautriųjų sąraše |
| Gyvybės signalas | Pasirašyta žyma kiekviename pakete, kad sustojęs rinktuvas būtų matomas kaip spraga, o ne kaip tyla |

Numatytasis jautriųjų sąrašas apima `.env` failus, raktus, sertifikatus, slaptažodžių duomenų bazes ir duomenų bazių iškrovas (dump). Saugykla gali sąrašą išplėsti arba pakeisti. Paketų turinys ir failų turinys niekada neįrašomi.

## Nustatykite fiksavimo lygį

Kiekviena saugykla turi vieną lygį. Aukštesnis lygis įrašo viską, ką įrašo žemesnis.

| Lygis | Kas įrašoma |
|---|---|
| `basic` | Santrauka kas 5 minutes pagal paskirties vietą, prievadą ir protokolą |
| `standard` | Srauto įrašas kas minutę, su procesu ir DNS vardu |
| `full` | Viskas, kas įrašoma lygiu `standard`, ir failų atvėrimai jautriuose keliuose |

```bash
rdc forensics level mail standard
```

Lygis ribojamas tuo, ką apima planas, o planas be ekspertizės kvotos nieko neįrašo. Ekspertizė yra tik mokamuose planuose, ir perėjus į aukštesnį planą istorija pradedama nuo nulio. Plano ekspertizės kvota yra ketvirtadalis jo atsarginių kopijų duomenų saugyklos kvotos ([Kainos](/lt/pricing)).

Saugykla, kurios išeinantis srautas staiga smarkiai viršija jai įprastą lygį, automatiškai 24 valandoms pereina į `full` ([Ekspertizė: aptikimas](/lt/docs/forensics-detection)).

## Kvota ir saugojimas

Kai kvota užpildyta, pirmiausia šalinami seniausi įrašai. Naujausių 7 dienų įrašai užrakinti ir niekada nešalinami. Jei vien užrakinti įrašai viršija kvotą, nauji paketai atmetami, o kai numatomas gaunamas kiekis netilptų, lygis sumažinamas iki `basic`. Savininkai ir administratoriai informuojami pasiekus 80 procentų kvotos, sumažinus lygį iki `basic` ir atmetus paketus.

Paskelbto incidento įrašai saugomi dar 30 dienų po incidento užbaigimo ([Reagavimas į incidentus](/lt/docs/incident-response)).

## Vientisumas

Įrašai siunčiami paketais kas 30 sekundžių. Kiekvieną paketą pasirašo įrenginys, ir jis susiejamas grandine su ankstesniu, todėl pašalintas ar redaguotas paketas nutraukia grandinę. Įrenginys gali įrašus pridėti, bet negali jų perrašyti ar ištrinti. Nutrūkus ryšiui paketai laukia įrenginyje. Dienos audito failai susiejami grandine taip pat.

`rdc forensics verify` ir mygtukas **Tikrinti įrodymus** tyrimo puslapyje perskaičiuoja grandines ir išvardija visas spragas ar pakeitimus.

## Ką Rediacc gali perskaityti

Paskyrų serveris skaito paskirties vietas, prievadus, procesų pavadinimus, DNS vardus, baitų skaičius ir jautrių failų kelius, nes jų reikia laiko juostai ir aptikimui. Įeinantys klientų adresai saugomi sutrumpinti ir po 30 dienų visiškai ištrinami, o grandinė vis tiek patvirtinama. Išeinančios paskirties vietos lieka pilnos, nes jos yra įrodymai.

Klientai įrašus skaito per tyrimą, kuriam reikia mokamo plano, savininko arba administratoriaus vaidmens ir neseno pakartotinio autentifikavimo. Kiekviena peržiūra įrašoma į auditą. Rediacc pagalba ekspertizės duomenis mato tik pagal ribotos trukmės leidimą, kurį išduoda klientas. Tvarkymo sąlygos nurodytos [duomenų tvarkymo sutartyje](/lt/data-processing-agreement).

## Susiję puslapiai

- [Ekspertizė: aptikimas](/lt/docs/forensics-detection)
- [Reagavimas į incidentus](/lt/docs/incident-response)
- [Incidentų ataskaitos](/lt/docs/incident-reports)
