---
title: Saugumo pranešimai
description: Kaip saugumo pranešimai pasiekia komandą, kaip tikrinamas pažeidžiamumas, kas patvirtina pataisymą ir kaip valdyti, ką gaunate.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: lt
sourceHash: "07c071a3bfbb96a4"
---

# Saugumo pranešimai

Rediacc stebi viešus pažeidžiamumų šaltinius, atrenka svarbius įrašus ir pristato juos kiekvienai komandai kaip bylą. Byloje fiksuojama, ar paveikti komandos konteineriai, kas ja rūpinasi ir koks pataisymas pasirinktas bei patvirtintas.

## Šaltiniai ir atrinktas srautas

- **Šaltinių įrašai** gaunami iš OSV duomenų bazės ir CISA Known Exploited Vulnerabilities sąrašo. Šaltinis, kurio nepavyksta pasiekti, rodomas kaip nepasiektas nuo nurodyto laiko, niekada ne kaip švarus.
- **Atrinkti pranešimai** yra Rediacc paskelbti įrašai: paveikti komponentai ir versijos, pažeidžiamumo patikra, užklausa pataisymui, svarba ir žyma, ar pažeidžiamumas jau išnaudojamas. Jie gaunami kaip pasirašytas srautas, ir kiekvieno įrašo parašas patikrinamas prieš naudojant.

Diegimuose be išorinio ryšio srauto failas importuojamas su `rdc advisory import <file>`.

## Nuostatos

Nustatymų kortelėje „Saugumo pranešimai“ nustatoma mažiausia svarba, praleistini komponentai ir ar gauti transliacijas. Transliacija siunčiama kiekvienai komandai, nes kol nepatikrinta, nežinoma, ar ji paveikta. Pagal numatytuosius nustatymus ją gauna savininkas ir komandos administratoriai, o kiekvienas naudotojas gali jos atsisakyti. Komandos su technologijų žymomis taip pat gauna atitinkamus pranešimus ([Agentinės operacijos](/lt/docs/agentic-operations#stack-labels)).

## Bylų lenta

`/account/advisories` išvardija komandos bylas su svarba, būsena, paveiktomis saugyklomis ir įvertinimais, nurodo, kas bylą perėmė, taip pat bendrą pokalbį ir neatsakytus klausimus.

| Veiksmas | Poveikis |
|---|---|
| **Tikrinti dabar** | Įvykdo pažeidžiamumo patikrą |
| **Taisyti su DI** | Sutikimo paspaudimas, paleidžiantis modelį per paties nario DI tiekėją |
| **Perimti** | Pažymi, kad narys su ja dirba; kiti mato, kas ją perėmė, ir prisijungia prie pokalbio |
| **Praleisti**, **Atidėti** | Uždaro bylą nurodžius priežastį arba paslepia ją 1, 7 ar 30 dienų |

## Pažeidžiamumo patikra

`rdc advisory check <advisory-id> [<repo-ref>...]` be modelio iškvietimo įvykdo pranešimo patikrą konteineriuose ir pateikia kiekvieno konteinerio įvertinimą: atviras pažeidžiamumui, pažeidžiamas, bet nepasiekiamas, nepaveiktas arba nežinoma (niekada nelaikoma saugiu). Žr. [Saugumo pranešimai: patikros ir pataisymai](/lt/docs/security-advisories-fixes#exposure-check).

## Taisymo strategijos

[Strategijos](/lt/docs/security-advisories-fixes#strategies) yra apibrėžtos, prie kiekvienos nurodyta, kokie duomenys prarandami. Klausimo kortelė, kuri jas siūlytų, yra suplanuota, bet dar neprijungta.

## Patvirtinimai

Šiandien asistentas bylos pokalbyje veikia kaip bet kuriame kitame pokalbyje: prieš kai kuriuos veiksmus jis paklausia, o kiti veiksmai gali būti atliekami neklausiant ([asistento pokalbis](/lt/docs/ai-console#assistant-chat)). Suplanuota, bet dar neprijungta: komandos administratorius pasirenka strategiją, patvirtinimo apimtį ir priima kiekvieną sprendimą dėl duomenų praradimo; galioja pirmas atsakymas, jis įrašomas su atsakiusiojo vardu.

Kai tai bus prijungta, vienas patvirtinimas apims vieną žingsnį, visus duomenims saugius pasirinktos strategijos žingsnius vienoje saugykloje, tą pačią strategiją visose paveiktose saugyklose arba nuolatinį leidimą saugiems pranešimo žingsniams nurodytose saugyklose. Patvirtinimas susiejamas su planu, todėl kitam planui reikia atskiro, ir jis nebegalioja po 24 valandų. Žingsnis, per kurį galima prarasti duomenis, niekada netvirtinamas iš anksto: prieš jį vykdant klausiama, ir joks nuolatinis leidimas to nepakeičia.

### Patvirtinimas iš įspėjimo

1. Atverkite įspėjimą, kuris nuves į `/account/approve/` su užklausa.
2. Perskaitykite planą, kuris parodomas prieš ko nors klausiant.
3. Patvirtinkite prieigos raktu, susietu su ta užklausa. Jei prieigos rakto nėra, naudojamas prisijungimo seansas ir papildomas patvirtinimas.

Tame pačiame puslapyje, lyginant atitikties kodą, patvirtinamos ir CLI pateiktos komandos. Tvirtinkite tik tada, kai jis sutampa su kodu, parodytu ten, kur paleista komanda. Nebegaliojančios užklausos patvirtinti negalima.

## Turinio rengimas (root)

`/account/admin/advisories` yra pagrindinio (root) diegimo rengimo puslapis. Jame išvardyti šaltinių įrašai, redaguojami atrinkti pranešimai, jie peržiūrimi su bandomaisiais patikros duomenimis, paskelbiami arba atšaukiami. **Rengti su DI** naudoja Rediacc kreditus. Transliacijos žyma atveria bylą kiekvienai komandai.

## Susiję puslapiai

- [Saugumo pranešimai: patikros ir pataisymai](/lt/docs/security-advisories-fixes)
- [Agentinės operacijos](/lt/docs/agentic-operations)
- [DI agentų saugumas](/lt/docs/ai-agents-safety)
