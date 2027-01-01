---
title: DI agentų saugumas ir apsaugos priemonės
description: >-
  Kaip Rediacc neleidžia DI programavimo asistentams nutekinti paslapčių,
  perrašyti prisijungimo duomenų ar pasididinti teisių: vienas sprendimas visose
  sąsajose, žmogaus sutikimas kartu su politikos viršutine riba ir maišų grandine susietas
  audito žurnalas.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: lt
sourceHash: "deb45322557afc46"
---

Kai `rdc` valdo Claude Code, Cursor, Gemini CLI, Copilot CLI ar panašus asistentas, CLI tai aptinka ir taiko griežtesnes taisykles nei žmogui prie klaviatūros. Apsaugos priemonės galioja net tada, kai agentas bando jas apeiti įkalbinėdamas.

## Ką agentai gali ir ko negali

- **Leidžiama:** skaityti konfigūraciją su užmaskuotomis paslaptimis (`config show`, `config field get`) ir naudoti `config field set`, kai keičiami tik vieši laukai arba kai kartu nurodoma teisinga `--current` reikšmė.
- **Atmetama, žmogui yra alternatyva:** bet koks `--reveal` (naudokite `--digest`) ir `term connect <machine>` be saugyklos (sukurkite saugyklos atšaką ir junkitės prie jos).
- **Atmetama, apeiti negalima:** bet kokios formos `config edit`, `config field rotate`, konfigūracijos atsarginės kopijos atkūrimas ir `vault disable`. Taip pat politikos, paskyrų serverio, sąsajos su konfigūracijų duomenų saugykla, DI teikėjo adreso, debesijos teikėjo modulio šaltinio ar programos, kurią rdc diegia įrenginiuose, kelio keitimas. Tai žmogus atlieka terminale.
- **Atmetama be žmogaus sutikimo:** pagrindinės (grand, gamybinės) saugyklos keitimas, keitimas, kas gali prisijungti prie įrenginio (`config access`, `machine access`), ir klasterio ar duomenų talpyklos gyvavimo ciklo operacijos.

Kiekvienas atmetimas įrašomas į [audito žurnalą](/lt/docs/ai-agents-safety-audit). Agentai viso konfigūracijos dokumento redaguoti negali, nes jame laikomas kiekvienos saugyklos disko raktas.

## Kaip aptinkami agentai

CLI laiko procesą agentu, kai `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` ar `COPILOT_CLI` yra `1` arba nustatytas `CURSOR_TRACE_ID` jo paties aplinkoje, o Linux sistemoje ir bet kurio tėvinio proceso aplinkoje, todėl agentas, išvalęs savo kintamuosius, vis tiek aptinkamas. Aptikimo išjungti negalima, o nuotoliniai MCP iškvietimai visada laikomi agento iškvietimais.

## Vienas sprendimas: žmogaus sutikimas ir politikos viršutinė riba

CLI, abu MCP serveriai, `rdc --proxy` ir žiniatinklio konsolė naudoja vieną bendrą sprendimą, todėl atmeta ir leidžia tuos pačius dalykus. Agentas veikia tik ten, kur tenkinamos abi sąlygos.

1. **Politikos viršutinė riba.** Organizacijos politika, susiaurinta komandos politikos, nustato, kokias komandas, įrenginius ir saugyklas gali naudoti iškvietėjas ir ar apskritai leidžiami pagrindinių saugyklų pakeitimai bei klasterio operacijos. Kai politikos įrašo nėra, veikti gali savininkai ir administratoriai, o nariai negali. Per komandų paslaugą originalios programos pakeitimui tuomet reikia žmogaus prieigos rakto būtent tam vienam žingsniui. Joks prijungtas DI tokio pakeitimo nedaro, kaip ir jokia užduotis, vykdoma be žmogaus. Saugomos konfigūracijos organizacijos politiką rašo tik savininkai ir administratoriai, komandos administratorius gali rašyti ir savo komandos politiką, o vietinis konfigūracijos failas gali turėti savo politiką, kurią `rdc` leidžia keisti tik žmogui ([saugumo modelis](/lt/docs/security-model#policy)).
2. **Žmogaus sutikimas.** Neperžengdamas šios ribos, žmogus nurodo, kurią pagrindinę saugyklą ar klasterį agentas gali keisti.
   - **Vietiniai agentai:** terminale eksportuokite `REDIACC_ALLOW_GRAND_REPO` (saugyklų pavadinimai arba `*`) ar `REDIACC_ALLOW_CLUSTER_OPS` (klasterių pavadinimai arba `*`), tada paleiskite agentą. Kintamasis, kurį agentas nustato seanso metu, neskaičiuojamas.
   - **Nuotoliniai agentai:** sutikimai yra leidimo (grant) dalis ([nuotolinis MCP serveris](/lt/docs/ai-agents-mcp-remote)).

Sutikimas niekada nepraplečia politikos viršutinės ribos. Atšakoms sutikimo nereikia, o saugykla, kurios CLI negali atpažinti, laikoma pagrindine.

Windows sistemoje patikra silpnesnė nei Linux ir macOS. Jei CLI negali patikrinti sutikimo, ji jį atmeta ir praneša, kad patikra buvo neprieinama; tai išsprendžiama iš naujo įdiegus `rdc`.

Prieš ardantį pagrindinės saugyklos pakeitimą, pavyzdžiui, `repo delete`, vis tiek klausiama: MCP klientas parodo užklausą, o CLI atveju žmogus pakartoja komandą su `--confirm-grand <repo>`.

Kiekvienas atmetimas turi pastovų klaidos kodą, pavyzdžiui, `POLICY_DENIED`, `GRAND_REPO_DENIED` ar `AGENT_OPT_IN_MISSING`, todėl scenarijus gali šakotis pagal kodą ([JSON išvesties žinynas](/lt/docs/ai-agents-json-output)).

## Elgsenos modelio ribos

Apsaugos priemonės yra elgsenos, o ne kriptografinės. Agentas, veikiantis tuo pačiu naudotoju, kuriam priklauso konfigūracijos failas, gali tą failą tiesiogiai skaityti ir keisti, įskaitant jo vietinę politiką. Jei reikia kriptografinio užtikrinimo, naudokite [šifruotą konfigūracijų duomenų saugyklą](/lt/docs/config-storage), kurioje serveris atmeta įrašymą, jei `--current` sąlyga netenkinama.

## Ko Rediacc neizoliuoja

Apsaugos priemonės saugo pačios Rediacc išteklius, o ne trečiųjų šalių paslaugas, kurių prisijungimo duomenys laikomi saugykloje. Atšaka nukopijuoja pirminės saugyklos diską, įskaitant `.env` failus. Žr. [Paslaptys, maskavimas ir atšakos](/lt/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Susiję puslapiai

- [Paslaptys ir maskavimas](/lt/docs/ai-agents-safety-secrets)
- [Audito žurnalas](/lt/docs/ai-agents-safety-audit)
- [MCP serverio sąranka](/lt/docs/ai-agents-mcp)
- [Saugumo modelis](/lt/docs/security-model)
