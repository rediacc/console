---
title: Agentinės operacijos
description: Radiniai, komandos prižiūrėtojas, automatiniai pokalbiai, technologijų žymos ir atsiliepimų siuntimas Rediacc žiniatinklio portale.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: lt
sourceHash: "65ce84b8bfcd76de"
---

Agentinės operacijos problemas komandos įrenginiuose paverčia darbu, kurį komanda mato ir gali atlikti. Kiekviena patikrų rasta problema, pavyzdžiui, sustojęs konteineris ar pavėluota atsarginė kopija, atveria vieną bendrą pokalbį. Saugumo pranešimas vietoj to atveria bylą, o jos pokalbis prasideda, kai narys pasirenka **Taisyti su DI**. Problemas randančios patikros yra deterministinės ir nekviečia jokio modelio. Modelis paleidžiamas tik žmogui paspaudus.

## Radiniai

Kiekviena problema yra radinys, turintis šaltinį (advisory, health, backup, forensics arba feedback), kodą, svarbos lygį (info, warning, error arba critical) ir objektą. Radinio būsena yra open, fixing, fixed, snoozed arba dismissed. Kai problema išnyksta, jos pokalbis pažymimas kaip išspręstas ir išsaugomas.

Kiekvienam kodui priskirta taisymo klasė, ribojanti agento savarankiškumą:

- **Auto-safe.** Mažos rizikos taisymai, pavyzdžiui, konteinerio paleidimas iš naujo ar nenaudojamų atvaizdų išvalymas. Jie vykdomi dalyvaujant komandos nariui ir per [darbo be priežiūros laikotarpį](/lt/docs/agentic-operations-unattended).
- **Auto-with-backup.** Vykdoma tik sėkmingai padarius momentinę kopiją ir žmogui atsakius į klausimo kortelę.
- **Operator-only.** Pokalbis parodo tikslią komandą ir niekada jos nevykdo.

Saugumo pranešimų taisymai niekada nėra automatiniai ([Saugumo pranešimai](/lt/docs/security-advisories)).

Serveryje saugomi tik kodai, svarbos lygiai, būsenos ir objektų maišos. Saugyklų pavadinimai, konteinerių pavadinimai ir žurnalo eilutės lieka šifruotame pokalbio turinyje, kurį galima perskaityti tik atrakinus konfigūraciją. Atsarginės kopijos klaida ateina kaip priežasties kodas, o jos laisvo teksto informacija užšifruojama įrenginyje.

## Komandos prižiūrėtojo įjungimas

1. Komandos administratorius atveria komandos nustatymus.
2. Nustatykite patikrų intervalą: išjungta (numatytoji reikšmė), 15 minučių, 30 minučių, 1 valanda arba 4 valandos.

Patikros vykdomos naršyklėje to komandos nario, kuris yra atvėręs ir atrakinęs konsolę, o be tokio nario niekas nevykdoma. Kai intervalas yra 1 valanda, apie 09:10 sustojusį konteinerį pokalbis atveriamas ne vėliau kaip 10:10. Vienu metu patikras vykdo tik vienas atrakintas seansas.

## Automatiniai pokalbiai

Kiekvienas naujas ar pasikeitęs atviras radinys atveria arba atnaujina vieną pokalbį, kuris prasideda deterministiniu tekstu, pavyzdžiui, konteinerio pavadinimu, išėjimo kodu ir paskutinėmis žurnalo eilutėmis. Automatiniai pokalbiai bendrinami su komanda ir pokalbių istorijoje rodomi skyriuje **Automatizuota**, virš skyriaus „Prisegti“.

Atsakymas prilygsta sutikimui: jis paleidžia modelį per naudojamą DI tiekėją. Kai taisymas yra Auto-safe, mygtukas **Taisyti** visai komandai pažymi radinį kaip taisomą ir atveria jo pokalbį. Prieš kai kuriuos veiksmus asistentas paklausia nario, o kiti veiksmai gali būti atliekami neklausiant ([Pokalbis su asistentu](/lt/docs/ai-console#assistant-chat)).

## Technologijų žymos

Technologijų žymos įvardija saugykloje veikiančius komponentus, pavyzdžiui, nginx, postgres ar php. Pagal jas saugumo įspėjimai nukreipiami reikiamai komandai. Jos saugomos nešifruotos ir parenkamos iš fiksuoto komponentų sąrašo.

1. Saugykloje pasirinkite **Propose labels**. Trumpas pokalbis su agentu perskaito compose failus, atvaizdus ir veikiančius procesus. Žymai reikia įrodymo: veikiančio proceso, atvaizdo sluoksnio arba įdiegto paketo, ir kiekviena žyma turi po vieną jo eilutę.
2. Patvirtinkite, pataisykite arba atmeskite kiekvieną žymą. Iki tol niekas neįrašoma.
3. Arba komponentus iš sąrašo pridėkite ir pašalinkite rankiniu būdu, be agento.

## Atsiliepimo pateikimas

**Pateikti atsiliepimą** yra žinutės lauko pliuso meniu. Sutrikus vykdytojui, nepavykus pokalbio žingsniui ar įvykus puslapio klaidai, pokalbyje taip pat parodoma kortelė su šiuo pasiūlymu, ir kol kortelė nepaspausta, modelis nekviečiamas. Agentas užduoda kelis klausimus ir parengia ataskaitos juodraštį, iš kurio pašalinta jautri informacija. Niekas nesiunčiama, kol juodraštis nepatvirtintas.

Po pokalbio juosta esanti eilutė „Rediacc naudoja DI ir gali klysti.“ veda į šį puslapį.

## Susiję puslapiai

- [Darbo be priežiūros laikotarpis ir įrenginio raktas](/lt/docs/agentic-operations-unattended)
- [Saugumo pranešimai](/lt/docs/security-advisories)
- [DI žiniatinklio portale](/lt/docs/ai-console)
