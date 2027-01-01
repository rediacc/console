---
title: "Reagavimas į incidentus: tyrimas, paskelbimas ir įrodymų išsaugojimas"
description: "Pradėkite saugyklos ar įrenginio tyrimą, patikrinkite įrodymus, paskelbkite incidentą, kad jie būtų užfiksuoti ir prasidėtų 24 valandų ir 72 valandų terminai, ir eksportuokite su rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: lt
sourceHash: "6d60d39c552007d6"
---

# Reagavimas į incidentus

Ši eiga skirta incidentui paties kliento saugyklose. Ji naudoja įrašus, aprašytus puslapyje [Ekspertizė](/lt/docs/forensics). Rediacc debesijoje laikomose paskyrose šie įrašai planuojami ir dar neprieinami. Incidentai pačios Rediacc sistemose nagrinėjami pagal [Reagavimą į saugumo incidentus](/lt/docs/security-incident-response).

## Prieiga

Tyrimui reikia mokamo plano ir savininko arba administratoriaus vaidmens. Pradedant tyrimą prašoma neseniai pakartoto autentifikavimo, o pradėtas tyrimas lieka atvertas 60 minučių. Kiekviena peržiūra įrašoma į audito žurnalą. Rediacc pagalbos tarnyba duomenis mato tik pagal kliento išduotą leidimą, kuris galioja ne ilgiau kaip 7 dienas ir gali būti bet kada atšauktas.

CLI skaitymui reikia teisės `forensics:read`, o paskelbti ir užbaigti incidentą reikia `incident:manage`. Savininkai ir administratoriai abi gauna po padidintų teisių patvirtinimo naršyklėje, portale.

## Peržiūrėkite laiko juostą

Portale **Tyrimas** pirmiausia paprašo nurodyti programą arba serverį ir laiką. Sąraše pažymėta kiekviena programa ir serveris, kurie neatsiuntė įrašų. Programos puslapyje ir serverio puslapyje yra mygtukas **Tyrimas**, atveriantis tiesiai jų laiko juostą.

Puslapis **Tyrimas** sujungia vienos saugyklos ar įrenginio audito įvykius, vykdymus, tinklo srautus, failų atvėrimus ir anomalijas į vieną laiko juostą, ne ilgesniam kaip 31 dienos laikotarpiui. Atkarpa be įrodymų rodoma kaip spragos eilutė, nurodanti įrenginį ir priežastį. Tuos pačius duomenis galima gauti per CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` ir `--until` priima ISO 8601 laiko momentą arba laiko tarpą atgal nuo dabar, pavyzdžiui, `90m`, `24h` ar `7d`. Numatytasis laikotarpis yra paskutinės 24 valandos.

## Patikrinkite įrodymus

**Tikrinti įrodymus** naršyklėje iš naujo apskaičiuoja laikotarpio maišų grandines ir išvardija visas spragas ir pakeitimus. Didesnės kaip 2 GiB apimties įrodymai naršyklei per dideli, todėl tikrinkite juos iš katalogo:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Radusi spragą ar pakeitimą, komanda baigiasi kodu `1`. `--machine-key` pateikia 64 simbolių įrenginio raktą, gautą ne iš to katalogo, ir jį galima nurodyti kelis kartus.

## Paskelbkite incidentą

Paskelbus incidentą įrodymai užfiksuojami: incidentas įrašomas su laikotarpiu, paskelbusiu asmeniu ir sužinojimo laiku, laikotarpis apsaugomas nuo šalinimo, saugyklos atšaka sukuriama kaip momentinė kopija su žyma `incident-<id>`, o duomenų rinkimas perjungiamas į `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Nuo sužinojimo momento, kurį galima nurodyti ankstesnį nei paskelbimas, bet niekada ne vėlesnį, pradedami skaičiuoti trys terminai:

| Terminas | Iki kada |
|---|---|
| Ankstyvasis įspėjimas | 24 valandos nuo sužinojimo |
| Pranešimas | 72 valandos nuo sužinojimo |
| Galutinė ataskaita | Vienas kalendorinis mėnuo nuo pranešimo |

`rdc incident status [id]` rodo kiekvieno termino būseną: laukiama, liko mažiau nei 6 valandos, pradelsta arba įvykdyta.

Nepavykus veiksmui įrenginyje, įrašas išlieka, komanda baigiasi kodu `1` ir nurodo komandą, kuri pakartoja tik nepavykusius veiksmus:

```bash
rdc incident declare mail --resume <id>
```

`--resume` išlaiko pradinį laikotarpį ir sužinojimo laiką, todėl jo negalima naudoti kartu su `--since`, `--until` ir `--aware-at`.

## Eksportuokite įrodymus

```bash
rdc incident export <id> --out ./incident-evidence
```

Eksporte yra incidento įrašas, laiko juosta ir neapdoroti įrodymų failai. Grandinės patikrinamos eksportuojant, o rezultatas įrašomas į `verification.json`. Jei įrodymuose yra spraga ar pakeitimas, komanda baigiasi kodu `1`. Su `--stage` vietoj to įrašoma pasirašyta ataskaita ([Incidentų ataskaitos](/lt/docs/incident-reports)).

## Užbaikite incidentą

```bash
rdc incident close <id>
```

Įrodymų apsauga baigiasi praėjus 30 dienų po užbaigimo.

## Susiję puslapiai

- [Ekspertizė](/lt/docs/forensics)
- [Incidentų ataskaitos](/lt/docs/incident-reports)
- [Reagavimas į saugumo incidentus](/lt/docs/security-incident-response)
