---
title: Žiniatinklio konsolė
description: Vykdykite visą rdc CLI naršyklėje su formomis, išteklių parinkikliais, patvirtinimais ir vykdymų istorija
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: lt
sourceHash: "ce58fbd1a08359b1"
---

# Žiniatinklio konsolė

Žiniatinklio konsolė yra `rdc` CLI naršyklės sąsaja adresu `/account/console`. Ji sugeneruojama iš CLI sutarties, todėl kiekviena komanda turi formą su patikra ir išteklių parinkikliais, o naujos komandos atsiranda automatiškai. Komandos, kurias galima [vykdyti per tarpinį serverį](/lt/docs/proxy-and-executor#what-can-run-through-a-proxy), turi ir mygtuką „Vykdyti“.

Konsolė yra mokama funkcija, paslėpta Free plane, ir valdoma vaidmenimis, todėl organizacijos administratorius nustato, kas ją mato.

## Konfigūracijos atrakinimas

Konsolė skaito įrenginius, saugyklas ir kitus išteklius iš šifruotos [konfigūracijų duomenų saugyklos](/lt/docs/config-storage) ir iššifruoja juos naršyklėje.

- **Užrakinta**: galima naršyti komandų katalogą ir visas formas.
- **Atrakinta**: komandos vykdomos, o parinkikliai užpildomi iš konfigūracijos. Atrakinkite atrakinimo raktu arba atkūrimo kodu.

Vienas atrakinimas galioja visiems atvertiems skirtukams, o įkėlus puslapį iš naujo konfigūracija lieka atrakinta. Paslaptys rodomos paslėptos, o atskleidžiama po vieną reikšmę 2 minutėms. Konfigūracija užsirakina paprašius, atsijungus arba praėjus nario pasirinktam neveiklumo laikui (nuo 5 minučių iki 4 valandų, numatyta 30 minučių), kurį riboja organizacija. Kai komanda turi kelias konfigūracijas, konsolė atveria numatytąją komandos konfigūraciją. Žr. [Komandų konfigūracijos](/lt/docs/config-storage#configs-per-team).

## Komandos vykdymas

1. Raskite komandą kataloge arba komandų paletėje (Cmd-K arba Ctrl-K).
2. Užpildykite formą. Parinkikliai išvardija įrenginius, saugyklas, duomenų talpyklas, duomenų saugyklas, klasterius, debesijos teikėjus ir atsarginių kopijų strategijas, o ranka įvesta reikšmė taip pat priimama.
3. Spustelėkite **Vykdyti**. Komanda ir tų konfigūracijos dalių, kurias paslauga jai atveria, raktai komandų paslaugai nusiunčiami užšifruoti, o išvestis grįžta srautu. Žr. [ką atveria debesijos komandų paslauga ir kiek laikui](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Formoje rodomą lygiavertę CLI komandos eilutę galite nukopijuoti į terminalą ar scenarijų.

Parinkikliai susieti tarpusavyje: pasirinkus įrenginį, saugyklų parinkiklis susiaurėja iki jo saugyklų, o nuorodos kūrimo įrankis sudaro `name:tag@machine`. Kai kurie parinkikliai duomenis gauna čia pat įvykdydami komandą, pavyzdžiui, įrenginio konteinerių sąrašą.

Daug konfigūraciją keičiančių komandų, pavyzdžiui, `config set` ar `machine add`, taip pat vykdomos komandų paslaugoje. Paslauga grąžina pakeitimą, o naršyklė jį patikrina ir įrašo. Komandos, kurių ten vykdyti negalima, pavyzdžiui, `config edit`, perduodamos konsolės konfigūracijos redaktoriui, kur pakeitimas užšifruojamas ir išsiunčiamas. Kurios komandos vykdomos nuotoliniu būdu, žr. [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor).

## Patvirtinimai

Pavojinga komanda keičia ar ištrina duomenis įrenginyje ar saugykloje ir jai reikia patvirtinimo.

- **Saugus režimas (numatytasis).** Konsolė parodo visą komandą ir paprašo vieno tvirtinimo rakto palietimo, galiojančio tai komandai vieną kartą.
- **Leisti rizikingai.** Kai organizacija tai įgalina, narys įjungia šį režimą laikotarpiui nuo 15 minučių iki 8 valandų. Juostoje rodomas pabaigos laikas, o režimas baigiasi anksčiau, jei užsirakina konfigūracija.
- **Netaikoma.** Pagrindinėms (grand) saugykloms ir visos saugyklos ištrynimui patvirtinimo prašoma ir tada, kai įjungta „Leisti rizikingai“, o DI siūlomoms komandoms „Leisti rizikingai“ netaikoma. Prieš kai kuriuos veiksmus DI paklausia nario, o kiti veiksmai gali būti atliekami neklausiant.

Pagal numatytuosius nustatymus atrakinimo prieigos raktas ir tvirtina. Žr. [Atrakinimo raktai ir tvirtinimo raktai](/lt/docs/config-storage#unlock-keys-and-approval-keys).

## Įrenginio pridėjimas

Komandų paslauga jungiasi tik prie įrenginių, kurių serverio tapatybė įrašyta. Pridedant naują įrenginį, konsolė parodo kontrolinį atspaudą, o administratorius jį vieną kartą patvirtina. Pasikeitęs SSH raktas (host key) atmetamas, kol administratorius nepatvirtina naujojo.

## Naršymas

- **Išteklių puslapiuose** išvardyti įrenginiai, saugyklos ir užduotys, o komandos prie jų pridėtos kaip veiksmai.
- **Vykdymų istorijoje** saugomi kiekvieno seanso ankstesni vykdymai, kad galėtumėte peržiūrėti išvestį ir pakartoti su tais pačiais parametrais.

## Susiję puslapiai

- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor)
- [Saugumo modelis](/lt/docs/security-model)
