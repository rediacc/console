---
title: Užduotys, bilietai ir apklausa
description: Kaip įrenginio lygmens komandos vykdomos kaip užduotys, kaip klientai prie jų vėl prisijungia ir kas nutinka tolesniems žingsniams
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: lt
sourceHash: "5d54f2b562339fb8"
---

# Užduotys, bilietai ir apklausa

Kiekviena įrenginio lygmens komanda įrenginyje vykdoma kaip užduotis. Nutrūkęs ryšys darbo nesustabdo, o bet kuris klientas gali vėl perimti užduotį pagal jos ID. Apie vykdymo modelį skaitykite puslapyje [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor).

## Užduoties stebėjimo langas

Vykdytojas užduoties įvykius srautu siunčia iki 20 sekundžių, o kai nėra ką siųsti, kas 10 sekundžių siunčia gyvybės signalą (heartbeat).

- Užduotis, baigta per šį langą, grąžina rezultatą toje pačioje užklausoje.
- Ilgesnė užduotis grąžina `state: running` su užduoties ID, prieš tai išvedusi eilutę, kurioje nurodytas įrenginys ir persidengiančios užduotys.

Tada klientas apklausia, kokių įvykių atsirado po paskutinės matytos eilutės, po tuščių atsakymų darydamas vis ilgesnes pertraukas, ir gali užduotį atšaukti. Abiem kvietimams taikoma ta pati politika kaip ir užduotį pradėjusiai komandai.

## Užduočių valdymas iš CLI

Kiekvienas paleidimas CLI konfigūracijos kataloge įrašo bilietą.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` baigiasi užduoties išėjimo kodu. Jei užduotis pavyko, bet kuris nors tolesnis žingsnis nepavyko arba dar laukia, komanda baigiasi kodu 1. Ctrl-C stebint išvestį atsijungia, bet užduoties neatšaukia.

## Tolesni žingsniai

Darbas, atliekamas po užduoties, pavyzdžiui, rezultato įrašymas į konfigūraciją ar sąrašo išvedimas, yra **žingsnis**, užfiksuotas biliete ir įrenginyje. Žingsnis įvykdomas vieną kartą ten, kur pirmiausia pastebima, kad užduotis baigta: pačioje komandoje, `rdc job wait`, kitos komandos išvedamame pranešime arba vykdytojo apklausoje.

- Sėkmės žingsnis vykdomas tik tada, kai užduotis pavyko. Nesėkmės žingsnis, pavyzdžiui, grąžinimas į ankstesnę būseną, vykdomas tik tada, kai ji nepavyko arba buvo atšaukta.
- Užduotis, baigta per stebėjimo langą, įvykdo savo žingsnius net ir klientui atsijungus.
- Žingsniai vykdomi tik tai konfigūracijai, kuri pradėjo užduotį. Bet kuri kita konfigūracija rodo `N steps pending for config <name>`.
- Kitos komandos pranešimas laukiančius žingsnius vykdo iki 20 sekundžių, ir tik tada, kai komanda paleista interaktyviai ir išveda tekstą. Su `-o json`, `-q` ar MCP jis nieko nevykdo ir į stderr išveda `steps pending: rdc job wait <id>`.
- Žingsnis, vykdomas jau pasibaigus jo komandai, nieko nedaro, jei tai, kam jis buvo skirtas, nuo to laiko pasikeitė. Prieš ką nors ištrindamas visam laikui, jis paklausia žmogaus prie terminalo; kai nėra žmogaus, galinčio atsakyti, jis to neištrina ir nurodo komandą, kurią reikia paleisti.
- Kol žingsniai laukia, paslauga veikia toliau, bet vėluoja DNS vardai, sertifikatų sinchronizavimas, URL sąrašas po `repo up`, atšakos, perkėlimo ar atkūrimo atsarginių kopijų tvarkaraščiai ir kito siuntimo bazinis įrašas. `rdc job list` rodo `steps pending`.

## Persidengiančios užduotys

Pradedant, kai toje pačioje saugykloje ar įrenginyje jau veikia kita užduotis, išvedamas įspėjimas su komanda, kuria prie jos prisijungiama. Kai persidengimo politika neleidžia pradėti, komanda baigiasi kodu 15 (`BUSY`), o atsisakyme išvardijamos persidengiančios užduotys.

## Komandos, kurios nėra užduotys

Interaktyvios komandos (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), kliento pusės perdavimai (`repo sync upload`, `download` ir `status`, `backup upload` ir `download`), `job` komandos, `serve`, `cluster kubeconfig` ir `machine access push` nevykdomos kaip užduotys. `machine provision` ir `deprovision` vietinės OpenTofu dalys vykdomos kliente. Visos kitos įrenginio lygmens komandos yra užduotys.

## Saugojimo trukmė

| Užduotis | Saugoma |
|---|---|
| Baigta tik skaitymo užduotis | 1 valandą |
| Bet kuri kita baigta užduotis | 7 dienas |
| Užduotis su nepaimtu žingsniu | 7 dienas |
| Vykdoma užduotis | Niekada nešalinama |

Eilėje (spool) laikoma daugiausia 2000 baigtų užduočių ir 256 MiB, pirmiausia šalinamos seniausios, praleidžiant užduotis su nepaimtais žingsniais. Valymas paleidžiamas pradedant užduotį, bet ne dažniau kaip kartą per valandą.

## Susiję puslapiai

- [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor)
- [Žiniatinklio konsolė](/lt/docs/web-console)
- [Vykdytojo prieiga ir įrenginių leidimai](/lt/docs/proxy-and-executor-access)
