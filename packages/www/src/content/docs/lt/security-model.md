---
title: Saugumo modelis
description: Kas ką mato konfigūracijų duomenų saugykloje, kokia raktų apimtis, kaip patvirtinamos pavojingos komandos ir ką galima atkurti.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: lt
sourceHash: "3b5fc7f8d9da3501"
---

# Saugumo modelis

Šiame puslapyje nurodyta, ką apsaugo konfigūracijų duomenų saugykla, kuris raktas ką atveria, kaip patvirtinamos pavojingos komandos ir ką galima atkurti. Apie sąranką žr. [Konfigūracijų duomenų saugykla](/lt/docs/config-storage), apie seansus ir žetonus žr. [Paskyros saugumas ir API](/lt/docs/account-security).

## Pagrindinė taisyklė

Vienas organizacijos raktas šifruoja visų komandų konfigūracijas, o įjungus [komandų izoliaciją](/lt/docs/config-storage#team-isolation) kiekviena komanda turi po raktą. Serveris saugo tik šifruotą tekstą. Jis niekada neturi nė vieno iš šių raktų, nario atrakinimo paslapties ar nario privačiojo rakto, todėl negali iššifruoti konfigūracijos. Debesijos komandų paslauga dirbdama savo darbinėje atmintyje atveria konfigūracijos dalis. DI pokalbiui tai visa konfigūracija, tačiau iš DI tiekėjų raktų tik naudojamas. [Ką ji atveria ir kiek laikui](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kas ką mato

![Raktų hierarchija](/img/security-key-hierarchy.svg)

![Kas mato konfigūracijos turinį](/img/security-who-can-see.svg)

| Ką turi užpuolikas | Ar mato konfigūracijos turinį | Kodėl |
|---|---|---|
| Tik duomenų bazės kopiją | Ne | Konfigūracijų duomenys duomenų bazėje nesaugomi |
| Duomenų bazę ir objektų duomenų saugyklą | Ne | Be nario atrakinimo rakto paties serverio apsaugos sluoksnių nepakanka |
| Visiškai pažeistą serverį | Ne iš saugomų duomenų | Serveryje nėra organizacijos rakto, atrakinimo paslapties ar privačiojo rakto. Pakeistą žiniatinklio programą teikiantis serveris gali pasinaudoti raktu, kol konfigūracija atrakinta ([Ko negali sustabdyti joks sprendimas](/lt/docs/security-model-console#what-no-design-can-stop)) |
| Pašalinto nario įrenginį | Tai, kas jau buvo atsisiųsta | Po kito rakto keitimo šis įrenginys negauna nieko |
| Nutekėjusius agento prisijungimo duomenis | Daugiausia vieną konfigūraciją to naudotojo vardu | Žr. [Saugumo modelis: agentai ir politika](/lt/docs/security-model-agents) |

Serveris vis tiek mato metaduomenis (konfigūracijų ID, komandas, versijas, laiko žymas, dydžius) ir gali atmesti ar uždelsti užklausas bei ištrinti konfigūracijas. Kiekvienas saugomas duomenų objektas susietas su savo duomenų saugykla, konfigūracija, komanda ir versija, todėl serveris negali nepastebimai jo sukeisti ar pakeisti, o CLI atmeta versiją, senesnę už jau matytą.

## Raktų apimtis

![Raktų apimtis](/img/security-key-scope.svg)

- Pagal numatytuosius nustatymus organizacija turi vieną konfigūracijų duomenų saugyklą ir vieną organizacijos raktą. Komandos tada yra serverio pusės prieigos kontrolė, o ne atskiri raktai. Kai įjungta [komandų izoliacija](/lt/docs/config-storage#team-isolation), kiekviena komanda turi savo duomenų saugyklą ir raktą.
- Kiekvienas narys turi asmeninį raktą, suteikiantį prieigą prie organizacijos rakto, o šį asmeninį raktą atveria kiekvienas nario atrakinimo būdas: atrakinimo raktas arba atkūrimo kodas.
- Kiekviena konfigūracija turi savo turinio raktą, todėl vienai konfigūracijai suteiktas leidimas neatveria jokios kitos.
- Įrenginio paslaptis užregistruoja vieną įrenginį be grafinės aplinkos ir veikia kaip ją sukūręs narys.

## Patvirtinimai ir prieigos raktai

Kiekvienai pavojingai komandai reikia vieno tvirtinimo rakto palietimo, o organizacija gali leisti laikinas išimtis. Vaidmenys ir režimai aprašyti puslapyje [Saugumo modelis: patvirtinimai, rakto keitimas ir atkūrimas](/lt/docs/security-model-approvals). Kiekvienas narys saugo atkūrimo kodą. Rekomenduojama turėti atskirą tvirtinimo raktą kitame įrenginyje.

## Politika

Organizacijos politika, kurią komandos politika gali dar susiaurinti, nustato ribą, ką daugiausia gali daryti agentas. Ji saugoma šifruota, todėl serveris negali jos perskaityti. Ją rašo tik savininkai ir administratoriai (ir komandos administratoriai savo komandai) su 2FA, iš naujo patvirtintu seansu (elevated session) ir patvirtinimu. Išsamiau puslapyje [Saugumo modelis: agentai ir politika](/lt/docs/security-model-agents#policy).

## Agentai ir nuotolinis MCP

Nuotolinio MCP URL nurodo leidimą ir neturi jokio rakto. Prisijungimo duomenys perduodami antraštėje, o URL įrašyti prisijungimo duomenys atmetami. Leidimas pagal numatytuosius nustatymus nustoja galioti po 7 dienų. Nutekėję prisijungimo duomenys veikia to naudotojo vardu toje vienoje konfigūracijoje, kol leidimas nenustoja galioti arba neatšaukiamas. Išsamiau puslapyje [Saugumo modelis: agentai ir politika](/lt/docs/security-model-agents#agents-and-remote-mcp).

## Rakto keitimas

Keičiant organizacijos raktą pakeičiamas kiekvienos konfigūracijos raktas, o pašalinti nariai negauna nieko ([išsamiau](/lt/docs/security-model-approvals#key-change)).

## Ką galima atkurti

Praradus įrenginį ar atrakinimo raktą, atkurti galima atkūrimo rinkiniu. Viską praradusį narį iš naujo prideda savininkas ar administratorius. Jei viską praranda paskutinis rakto turėtojas, atkurti nieko neįmanoma. Žr. [atkūrimas](/lt/docs/security-model-approvals#what-is-recoverable).

## Susiję puslapiai

- [Saugumo modelis: agentai ir politika](/lt/docs/security-model-agents)
- [Saugumo modelis: patvirtinimai, rakto keitimas ir atkūrimas](/lt/docs/security-model-approvals)
- [Saugumo modelis: konsolė, įrenginiai ir naršyklė](/lt/docs/security-model-console)
- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Paskyros saugumas ir API](/lt/docs/account-security)
