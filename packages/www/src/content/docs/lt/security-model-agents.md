---
title: "Saugumo modelis: agentai ir politika"
description: "Ką pasiekia agento leidimas ir nuotolinis MCP URL, kiek jie galioja ir kaip juos riboja organizacijos ir komandos politika."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: lt
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Saugumo modelis: agentai ir politika

DI agentas prie Rediacc jungiasi per nuotolinį MCP URL. Šiame puslapyje nurodyta, ką tas URL gali pasiekti ir kokia politika jį riboja. Platesnis modelis aprašytas puslapyje [Saugumo modelis](/lt/docs/security-model).

## Agentai ir nuotolinis MCP

![Nuotolinio MCP eiga](/img/security-remote-mcp-flow.svg)

Agento leidimas yra raktų turėtojas už nuotolinio MCP URL. Jis atveria vieną konfigūraciją arba tik leidime nurodytus įrenginius ir saugyklas. Leidimas, kuriame nurodyti įrenginiai ir nenurodyta jokių saugyklų, pasiekia tuose įrenginiuose esančias saugyklas. Jis niekada neturi organizacijos rakto. Agentas perskaito daugiausia tai, ką perskaito jo žmogus. Debesijos komandų paslauga atvertas dalis savo darbinėje atmintyje gali laikyti ir tarp iškvietimų, iki leidimo pabaigos ([išsamiau](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Galiojimo trukmė.** URL pagal numatytuosius nustatymus galioja 7 dienas, daugiausia 30 dienų, tada nustoja galioti arba atšaukiamas. Klientas su pasibaigusiu leidimu nusiunčiamas autorizuotis iš naujo.
- **Apimtis.** Leidimas pasiekia vieną konfigūraciją viename regione (eu, us arba asia). Kitam regionui pateiktas URL atmetamas nurodant teisingą regioną ir niekada nepersiunčiamas. Savo serveriuose įdiegta sistema yra vienas regionas.
- **Patvirtinimas.** Agentas veikia tik ten, kur tai leidžia ir žmogaus sutikimas, ir politikos viršutinė riba. Prieš kai kuriuos veiksmus laukiama žmogaus patvirtinimo, o kiti veiksmai gali būti atliekami neklausiant.
- **Ribos.** Agentas negali redaguoti politikos, skaityti slaptų reikšmių ar praplėsti savo leidimo.
- **Žalos apimtis.** Vien URL nieko neatveria. Nutekėję prisijungimo duomenys veikia kaip tas naudotojas savo vienoje konfigūracijoje, kol leidimas nustos galioti arba bus atšauktas. Atšaukite jį paskyros portale.

Įrankių išvestis pasiekia naudotojo prijungtą modelio teikėją, kurio Rediacc neparenka. Žr. [DI agentų saugumas](/lt/docs/ai-agents-safety).

### Savo serveriuose

Savo serveriuose įdiegtoje sistemoje duomenys nekeliauja per jokį Rediacc debesijos komponentą. Rediacc debesijos paslaugos ribą pakeičia prieiga prie pagrindinio kompiuterio, o įrankių iškvietimai vykdomi paties kliento komandų paslaugoje.

## Politika

![Politikos viršutinė riba](/img/security-policy-ceiling.svg)

Agentas veikia tik ten, kur tai leidžia ir žmogaus sutikimas, ir organizacijos bei komandos politika kartu.

Politika yra atskiras užšifruotas įrašas. Serveris jo negali perskaityti, o pakartotinai pateiktas ar sukeistas įrašas nepraeina vientisumo patikros.

- **Kas rašo.** Organizacijos politiką rašo tik organizacijos savininkas arba administratorius. Komandos politiką rašo tos komandos administratorius, savininkas arba administratorius.
- **Kaip.** Įrašymui reikia 2FA, padidintų teisių seanso ir patvirtinimo.
- **Kas skaito.** Kiekvienas narys ir kiekviena juos aptarnaujanti komandų paslauga.
- **Užraktai.** Organizacijos užrakintas nustatymas komandos politikoje nepaisomas.
- **Nėra politikos.** Konfigūracijoje be politikos įrašo galioja numatytoji taisyklė pagal vaidmenį: savininkai ir administratoriai gali veikti, nariai negali. Per komandų paslaugą net savininkas ar administratorius originalią programą pakeičia tik su prieigos raktu būtent tam vienam žingsniui. Jo prašoma žiniatinklio konsolėje, taip pat ir asistento kortelėje, o `rdc --proxy` parodo nuorodą į patvirtinimo puslapį. Prijungtas DI nekeičia jokio originalo.

## Susiję puslapiai

- [Saugumo modelis](/lt/docs/security-model)
- [DI agentų saugumas](/lt/docs/ai-agents-safety)
- [Saugumo modelis: konsolė, įrenginiai ir naršyklė](/lt/docs/security-model-console)
