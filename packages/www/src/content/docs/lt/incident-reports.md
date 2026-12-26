---
title: "Incidentų ataskaitos: etapais, pasirašytos ir patikrinamos"
description: "Sugeneruokite ankstyvąjį įspėjimą, pranešimą ir galutinę incidento ataskaitą JSON, STIX 2.1 arba PDF formatu, pasirašytą ir patikrinamą, su laukais, susietais su NIS2 ir BDAR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: lt
sourceHash: "e5e95424f08100dd"
---

# Incidentų ataskaitos

Paskelbus incidentą ([Reagavimas į incidentus](/lt/docs/incident-response)), parengiamos trys etapų ataskaitos, skirtos pateikti priežiūros institucijai. Ataskaitos planuojamos ir Rediacc debesijoje laikomose paskyrose dar neprieinamos. Rediacc dokumentus sugeneruoja iš įrodymų. Ar incidentas reikšmingas ir ar apie jį privaloma pranešti, sprendžia klientas, ir tai nurodyta kiekvienoje ataskaitoje. Rediacc kliento vardu nieko neteikia.

## Etapai

Kiekviename etape yra ir ankstesniojo skyriai.

| Etapas | Terminas | Prideda |
|---|---|---|
| Ankstyvasis įspėjimas | 24 valandos nuo sužinojimo | Antraštė, laiko juosta, įsilaužimo požymiai, įtariami piktavališki veiksmai ir tarpvalstybinis poveikis |
| Pranešimas | 72 valandos nuo sužinojimo | Pirminis įvertinimas, poveikis duomenims ir ATT&CK technikos |
| Galutinė | Vienas kalendorinis mėnuo nuo pranešimo | Pagrindinė priežastis ir poveikio mažinimo veiksmai |

Galutinė ataskaita teikiama po pranešimo, todėl pirmiausia sugeneruokite pranešimą. Prie kiekvieno fakto nurodyta, kaip jis žinomas: pastebėtas įrodymuose, įvestas kliento ar išvestas. Išvestas faktas turi patikimumo įvertį ir pagrindimą. Įvertinimas, duomenų kategorijos, valstybės narės, įtariama priežastis, atlikti veiksmai, kontaktinis asmuo ar punktas ir technikos įvedami incidento puslapyje prieš generuojant.

## Ataskaitos generavimas

Ten, kur ataskaitos prieinamos, jos parengiamos taip:

1. Atverkite incidento puslapį ir užpildykite tam etapui reikalingus kliento laukus.
2. Atsisiųskite etapą norimu formatu arba įvykdykite:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` taikoma tik kartu su `--stage`, numatytoji reikšmė `json`. Failas pavadinamas pagal ataskaitos ID.

| Formatas | Paskirtis |
|---|---|
| JSON | Pagrindinė, patikrinama forma |
| STIX 2.1 | Įsilaužimo požymių paketas grėsmių žvalgybos įrankiams |
| PDF | Skaitomas dokumentas su atsakomybės išlyga, QR kodu ir ataskaitos maiša kiekvienoje poraštėje |

PDF ataskaitos prieinamos visomis svetainės kalbomis.

## Ataskaitos tikrinimas

Kiekviena ataskaita pasirašyta, todėl aptinkamas bet koks pakeitimas po pasirašymo. Yra trys patikros:

- **Tikrinimo puslapis.** PDF esantis QR kodas atveria `/account/verify/report/<id>`. Patikra vyksta naršyklėje ir niekas neįkeliama. JSON failas patikrinamas visas. PDF galima tik sutikrinti su jo ataskaitos maiša, todėl tikrinkite JSON, iš kurio jis sudarytas.
- **CLI.** JSON ataskaitai:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Jei turinys ar parašas nesutampa, komandos išėjimo kodas yra `1`.
- **Įrodymų žyma.** Kiekvienoje ataskaitoje pateiktas to laikotarpio patikros **Tikrinti įrodymus** rezultatas.

## Laukų atitiktis

Ataskaitos laukai susieti su NIS2 23 straipsnio 4 dalimi ir BDAR 33 straipsnio 3 dalimi, todėl turinio nereikia perrašinėti. DORA didelio incidento šablonas (Įgyvendinimo reglamento (ES) 2025/302 I priedas) yra atskiras ataskaitų rinkinys su savo numeruotais laukais ir su NIS2 etapais nesusietas. Pavyzdžiui, sužinojimo laikas atitinka NIS2 23 straipsnio 4 dalies a punktą ir BDAR 33 straipsnio 1 dalį, o įvykių chronologija atitinka 23 straipsnio 4 dalies d punktą ir 33 straipsnio 3 dalies a punktą. Prie lauko, neturinčio atitikmens kuriame nors reglamentavime, nurodyta priežastis.

## Ko ataskaita neteigia

- Srautų įrašai įrodo kiekį ir paskirties vietą, bet ne turinį.
- Ar incidentas reikšmingas ir ar apie jį privaloma pranešti, sprendžia klientas.

## Susiję puslapiai

- [Reagavimas į incidentus](/lt/docs/incident-response)
- [Ekspertizė](/lt/docs/forensics)
- [Reagavimas į saugumo incidentus](/lt/docs/security-incident-response)
