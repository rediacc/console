---
title: Darbo be priežiūros laikotarpis ir įrenginio raktas
description: "Leiskite agentui dirbti per naktį, kai nieko nėra: 8, 12 arba 24 valandų laikotarpis arba įrenginio raktas, ir kiekvieno būdo rizika."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: lt
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Pagal numatytuosius nustatymus, kai nieko nėra, komandos įrenginiuose nieko nevyksta. Komandos administratorius gali leisti agentui nustatytą laikotarpį dirbti be priežiūros, o organizacijos savininkas vietoj to gali įjungti įrenginio raktą, kuris veikia ne ilgiau kaip 30 dienų. Abu būdai taikomi tik pataisoms, kurias saugu pritaikyti automatiškai ([Agentinės operacijos](/lt/docs/agentic-operations#findings)).

## Pradėkite laikotarpį

1. Atrakindamas komandos administratorius pažymi **Leisti agentui dirbti, kai čia nieko nėra**.
2. Pasirinkite 8, 12 arba 24 valandas.
3. Perskaitykite toliau esantį įspėjimą ir pažymėkite jo langelį. Iš pradžių jis nepažymėtas, o laikotarpis prasideda tik jį pažymėjus. Sutikimas įrašomas kartu su teksto versija, laiku, naudotoju ir organizacija. Pasikeitus teksto versijai, prieš kitą naudojimą sutikimo prašoma iš naujo.

Laikotarpio metu:

- Vykdytojas savo darbinėje atmintyje atveria patvirtintus įrenginius ir saugyklas, konfigūracijos SSH raktą ir nustatymus ([išsamiau](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Patvirtinimas guli užšifruotas paskyrų serveryje, kol baigs galioti.
- Jis atlieka patikras komandos nustatytu intervalu ir pritaiko tik pataisas, kurias saugu pritaikyti automatiškai.
- Kiekviena kita pataisa ir kiekvienas pasirinkimas, dėl kurio galima prarasti duomenis, laukia kaip klausimo kortelė automatiniame pokalbyje, o komandos administratoriai gauna pranešimą ir įspėjimą.
- Vykdytojas atsiskaito kas 2 minutes. Jei 10 minučių signalo nėra, laikotarpis pažymimas sustabdytu, atsiranda radinys apie sustojusį agentą, o laikotarpį pradėjęs administratorius ir komandos administratoriai įspėjami.

## Laikotarpio pabaiga

Vykdytojas nebepradeda naujų darbų ir paprašo laikotarpį pradėjusio administratoriaus pasirinkti vieną iš dviejų atsakymų. Pasirinkus **Tęsti, kol bus baigta dabartinė užduotis (ne ilgiau kaip 2 valandas)**, vykdoma užduotis tęsiama, kol bus baigta, bet ne ilgiau kaip iki patvirtinimo galiojimo pabaigos, tada konteineris pašalinamas. **Pašalinti konteinerį dabar** pašalina jį iš karto. Darbui pasibaigus, vykdytojas pašalina atvertas konfigūracijos dalis. Agento pokalbių istorija išsaugoma.

## Rizika

Kol niekas nestebi, agentas gali sustabdyti paslaugą, ištrinti duomenis, kuriuos paliečia pataisa, arba pritaikyti netinkamą pakeitimą. Rediacc naudoja DI, o DI gali klysti. Rediacc sąlygos taikomos viskam, ką agentas daro laikotarpio metu.

Veiksmų, dėl kurių prarandami duomenys, niekada neapima joks laikotarpis, leidimas ar suteikta teisė. Kiekvienas iš jų vykdymo metu užduoda savo klausimą. Šis režimas visuose diegimuose lieka išjungtas, kol Rediacc nepažymi, kad galiojantis sutikimo tekstas yra peržiūrėtas, o iki tol parinktis išjungta ir nurodoma ši priežastis.

## Įrenginio raktas

Organizacijos savininkas gali įjungti raktą, kurį laiko įrenginys, patikroms be priežiūros be jokio laikotarpio. Jis atveria patvirtintus įrenginius ir saugyklas, konfigūracijos SSH raktą ir nustatymus ir neturi organizacijos rakto. Jam galioja tas pats apribojimas (tik saugios pataisos) ir ta pati peržiūros sąlyga.

Pavojaus tekstas griežtesnis: kol raktas neatšauktas ir nenustojo galioti (daugiausia po 30 dienų), įrenginyje esančiu raktu galima atverti patvirtintus įrenginius ir saugyklas su jų paslaptimis. Sutikimas įrašomas atskirai, o raktas rodomas sąraše su mygtuku **Atšaukti**. Pavogtas raktas yra saugumo pažeidimas, ir savininkui apie tai pranešama pranešimu apie pažeidimą. Įjunkite šį būdą tik įrenginyje, kuriuo pasitikima fiziškai ir administravimo požiūriu.

## Susiję puslapiai

- [Agentinės operacijos](/lt/docs/agentic-operations)
- [Saugumo pranešimai](/lt/docs/security-advisories)
- [Saugumo modelis](/lt/docs/security-model)
