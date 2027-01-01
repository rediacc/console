---
title: "Prenumerata ir licencijavimas"
description: "Kaip susiję planai, įrenginiai ir saugyklų licencijos ir kaip per CLI patikrinti bei atnaujinti licencijas."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: lt
sourceHash: "bbce4734116655b2"
---

# Prenumerata ir licencijavimas

Licencijavimas nusprendžia, kiek įrenginių apima prenumerata ir ar saugyklą galima sukurti, pakeisti jos dydį ar daryti jos atsarginę kopiją. Tam kartu veikia trys dalys. Paskyrų serveris pasirašo licencijas ir seka naudojimą. `rdc` darbo kompiuteryje paprašo licencijų ir per SSH įdiegia jas įrenginiuose. Rediacc agentas kiekviename įrenginyje patikrina įdiegtą licenciją vietoje, nesikreipdamas į paskyrų serverį.

## Dviejų rūšių ribos

- **Licencijos** apima įrenginius: viena licencija vienu metu apima iki 5 įrenginių. Naujas įrenginys pirmas 7 dienas nemokamas. Žr. [Įrenginiai ir klasteriai](/lt/docs/subscription-licensing-slots).
- **Saugyklų licencijos** yra pasirašyti failai, leidžiantys naudoti vieną saugyklą viename įrenginyje. Jose įrašytos plano ribos ir galiojimo pabaiga. Žr. [Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations).

Plano ribos imamos iš vienos bendro paketo lentelės, o testas užtikrina, kad licencijų ir komandų langeliai [kainų puslapyje](/lt/pricing) atitiktų tą pačią lentelę. Enterprise parduoda sertifikuotas partneris kliento šalyje arba tiesiogiai Rediacc.

| Planas | Licencijos | Įrenginiai | Saugyklos dydis (GB) | Diegimai per mėnesį | Naudotojai | Saugyklos | CPU viename įrenginyje |
|---|---|---|---|---|---|---|---|
| Nemokama licencija | 1 | Bet kiek | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1–{{limit:PROFESSIONAL.floatingMax}} | 5 vienai licencijai | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} vienai licencijai | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1–{{limit:BUSINESS.floatingMax}} | 5 vienai licencijai | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} vienai licencijai | Neribojama | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | nuo {{limit:ENTERPRISE.floatingMin}} | 5 vienai licencijai | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} vienai licencijai | Neribojama | Neribojama | Neribojama |

Enterprise saugyklos dydis ir diegimų per mėnesį skaičius yra numatytosios reikšmės, kurias Enterprise komercinis pasiūlymas gali padidinti.

## Kaip licencijuojama saugyklos komanda

1. Prisijunkite komanda `rdc auth login`.
2. Įvykdykite saugyklos komandą, pavyzdžiui, `rdc repo create` arba `rdc repo up`.
3. Jei reikiamos licencijos nėra arba ji pasibaigusi, `rdc` paprašo naujos iš paskyrų serverio.
4. `rdc` įrašo pasirašytą licenciją į įrenginį, ir šis ją patikrina vietoje prieš tęsiant operaciją.

Jei pirmoji licencijuojama operacija licencijos neranda, interaktyviame terminale pradedamas autorizavimas: CLI parodo URL, mėgina atverti naršyklę ir po patvirtinimo pakartoja vieną kartą. Neinteraktyvios aplinkos naršyklės niekada nelaukia. Joms reikia žetono su apribota teisių sritimi:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Taip pat galima aplinkoje nustatyti `REDIACC_TOKEN` ir `REDIACC_ACCOUNT_SERVER`. Žetono teisių sritį apribokite automatizavimui reikalingomis operacijomis. Kaip pasidalija darbo kompiuteris ir serveris, žr. [CLI ir serverio agentas](/lt/docs/cli-and-server-agent).

<a id="license-check"></a>

## Ką siunčia licencijos patikra

`rdc` paprašo licencijos iš paskyrų serverio, kai programa sukuriama, kopijuojama, perkeliama ar atkuriama. Įrenginys ją pratęsia pats, maždaug kas 30 dienų, o kopijos atveju maždaug kas 4 dienas. Licencija be paskyros pratęsiama kas 48 valandas. Veikiančioms programoms šio ryšio niekada nereikia.

| Siunčiama | Tikslas | Saugoma |
|---|---|---|
| Įrenginio kodas: aparatinės įrangos ID, sistemos ID ir tinklo plokščių adresų maiša | Susieti licenciją su įrenginiu ir skaičiuoti įrenginius | 13 mėnesių po paskutinio naudojimo |
| CPU skaičius | Patikrinti, ar įrenginio dydis atitinka planą | 400 dienų |
| Programos ir jos originalo ID, ar tai originalas, ar kopija, ir prašomas dydis | Išduoti tinkamą licenciją | Licencijų istorijoje 13 mėnesių po paskutinės programos licencijos arba tiek, kiek saugoma istorija, jei programai neįrašyta organizacija. Visa kita 400 dienų |
| Programos ID, saugomas kartu su organizacija, kuriai ji priklauso | Bet kada atkurti paties kliento duomenis ir apsaugoti nuo piktnaudžiavimo | Kol egzistuoja paskyra, paskui 24 mėnesius ID kontrolinė suma be paskyros. Su nemokama licencija ID neturi galiojimo pabaigos: viena tokia licencija vienai programai |
| Duomenų saugyklos ID | Susieti licenciją su ja | 400 dienų |
| Programoms, kurios nėra vienas šifruotas diskas, pavyzdžiui, Kubernetes: duomenų saugyklos tipas, dydis, pakeitimo laikas ir prieigos teisės. Kitais atvejais šifruoto disko ID | Pastebėti, kai licencija naudojama kitur | Nesaugoma |
| Prisijungusi paskyra | Žinoti, kas paprašė | 400 dienų |
| Ar tai naujas darbas, ar atkūrimas, ir kurios programos | Atkūrimui niekada nereikia laukti | Nesaugoma |
| Ar `rdc` veikia DI agentui | Įrenginys registruojamas kaip agento | Tiek, kiek saugomas įrenginys |
| Pratęsiant: dabartinė licencija arba jos datos | Pagrįsti pratęsimą ir praleisti tai, kam dar ne laikas | Nesaugoma |
| `rdc` versija | Atmesti per senas versijas | Nesaugoma. Su nemokama licencija 3 metus, kartu su sutikimu su sąlygomis |
| Tik nemokamos licencijos atveju: sutikimas su sąlygomis ir pareiškimas dėl uždarytų šalių | Įrodymas | Sutikimas 3 metus, pareiškimas 5 metus nuo metų, kuriais jis pateiktas, pabaigos |

IP adresas su licencija nesaugomas. Nemokamos licencijos atveju 72 valandas saugoma jo maiša su raktu. Pagal adreso šalį nusprendžiama, ar ten galima gauti naują licenciją. Šią šalį saugome tiek pat, kiek ir pareiškimą. Žr. [Uždarytos šalys](/lt/docs/installation#closed-countries).

Licencijos užklausoje nėra įrenginių ir programų pavadinimų ar failų turinio. Atskirai nuo to `rdc` rašo organizacijos [veiklos žurnalą](/lt/docs/account-security-activity): įrenginio ir programos pavadinimus, komandą, jos rezultatą ir klaidos tekstą; jis saugomas tris mėnesius. Naudojant [savo valdomą paskyrų serverį](/lt/docs/on-premise), įrenginiai bendrauja tik su juo.

## Kaip prasideda, pratęsiami ir baigiasi mokami planai

Mokami planai pradeda galioti iškart, o už juos išrašoma sąskaita faktūra. Apmokėti reikia per 14 dienų, o paskyra, kurios sąskaita praėjus maždaug 7 dienoms po to vis dar neapmokėta, grąžinama į jau apmokėtą planą arba, jei tokio nėra, į nemokamą. Jei įmonė paskyros portale užsisako metus ir dar niekada nėra apmokėjusi mūsų sąskaitos faktūros, jos pirmoji licencija iš pradžių turi ankstesnę pabaigos datą, kuri nurodyta užsakymo puslapyje. Sumokėjus ji įgyja visą trukmę nuo pirmos dienos. Mokamo plano bandomosios versijos nėra. Sertifikuotas Rediacc partneris gali išduoti bandomąją licenciją klientui, kuris rimtai svarsto Enterprise: iki 30 dienų ne daugiau kaip 10 įrenginių, vieną kartą klientui.

Mėnesinis planas pratęsiamas sąskaita faktūra. Kito mėnesio sąskaita išrašoma likus 14 dienų iki apmokėto mėnesio pabaigos, o apmokėjimo terminas yra paskutinė jo diena. Savininkai ir administratoriai gauna priminimus el. paštu. Nuo apmokėjimo termino dienos portalas jiems taip pat rodo, kas dar neapmokėta, banko rekvizitus ir dieną, kurią planas pasikeistų.

Verslo metinis planas irgi pratęsiamas sąskaita faktūra. Likus 60 dienų el. laiške nurodoma kitų metų kaina. Sąskaita išrašoma likus 30 dienų iki apmokėtų metų pabaigos, o apmokėjimo terminas yra paskutinė jų diena. Privataus asmens metinis planas po metų baigiasi: maždaug prieš mėnesį atsiunčiamas el. laiškas, ir nuo tada tą patį planą galima užsisakyti iš naujo, neprarandant apmokėtų dienų.

Pasikeitus Paslaugų teikimo sąlygoms, mokamas planas iki apmokėto laikotarpio pabaigos veikia pagal priimtą versiją. Sąskaita už kitą laikotarpį išrašoma, kai savininkas ar administratorius priima naują versiją.

Free planas (nemokama registruota paskyra) yra pradžia kiekvienai naujai paskyrai ir nuolatinis apatinis lygis. Paskyra į jį grįžta, kai mokama prenumerata baigiasi dėl nutraukimo ar neapmokėtos sąskaitos. Pasibaigus prenumeratai, veikiančios saugyklos veikia toliau. Kas ir kada sustoja, žr. [Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations).

Edge ir Stable kanaluose paskyra, planai ir ribos tie patys. Žr. [Laidų kanalai](/lt/docs/release-channels).

## Užsakymai, kainos ir PVM

Užsakymo puslapyje klausiama, kas užsako: verslas, viešoji įstaiga ar kita organizacija, ar privatus asmuo. Virš užsakymo mygtuko jame rodomas planas, licencijų skaičius, atsiskaitymo laikotarpis, kaina, PVM ir kada planas pratęsiamas ar baigiasi. Valiutą lemia sąskaitos šalis: eurai Europos Sąjungoje, Islandijoje, Lichtenšteine, Norvegijoje, Šveicarijoje, Jungtinėje Karalystėje, Andoroje, Monake, San Marine ir Vatikane, JAV doleriai visur kitur. Jei šalyje naudojama daugiau nei viena valiuta, pasirinkti galima užsakymo puslapyje ir meniu **Vieta ir kalba**. Tada kaina imama iš tos valiutos kainoraščio, o PVM priklauso nuo sąskaitos šalies. Apmokėtas laikotarpis išlaiko savo valiutą. Sąskaitos apmokamos banko pavedimu.

| Kas užsako | Rodoma kaina | PVM sąskaitoje |
|---|---|---|
| Verslas kitoje ES šalyje, PVM mokėtojo kodas patvirtintas | Be PVM | Nėra, verslas jį deklaruoja pats (atvirkštinis apmokestinimas) |
| Verslas už ES ribų | Be PVM | Nėra, nebent šalies ar valstijos teisė ten reikalauja mokesčio; jis parodomas prieš užsakant |
| Bet koks kitas verslas | Be PVM | Pridedamas ir parodomas prieš užsakant |
| Privatus asmuo ES | Visa kaina su PVM | Įskaičiuotas ir parodytas sąskaitoje |
| Privatus asmuo už ES ribų | Visa kaina | Tos šalies mokestis, jei jis taikomas, parodytas sąskaitoje |

Privatūs klientai gali užsisakyti Professional ir Business mėnesiui arba metams. Puslapyje [Kur prieinamas Rediacc](/lt/availability) kiekvienai šaliai nurodyta, ką gali užsisakyti įmonės ir privatūs klientai ir kodėl kažkas dar neįmanoma. Enterprise, komerciniai pasiūlymai, DI kreditai, priežiūros politikos ir mokamos paslaugos skirti tik verslui ir kitoms organizacijoms. [Kainų puslapyje](/lt/pricing) pasirinkus **Privatus asmuo (su PVM)** rodoma visa kaina kiekvienai ES šaliai. Įmonėms skirtos kainos tame puslapyje nurodytos be PVM.

Daugiau licencijų arba perėjimas iš Professional į Business įsigalioja iškart. Sąskaita išrašoma tik už skirtumą, tenkantį likusioms apmokėto laikotarpio dienoms, o laikotarpio pabaiga nesikeičia. Jei ši sąskaita lieka neapmokėta, atšaukiamas tik pakeitimas, o mokamas planas veikia toliau. Perėjus nuo mėnesinio prie metinio atsiskaitymo prasideda naujas laikotarpis, o nepanaudotos apmokėto mėnesio dienos išskaičiuojamos iš naujos sąskaitos. Sumažinti licencijų skaičių galima nuo kito laikotarpio per pagalbos tarnybą.

## Nutraukimas ir sutarties atsisakymas

Mokamą planą galima nutraukti bet kada. Jis galioja iki jau apmokėto laikotarpio pabaigos, ir daugiau sąskaitų neišrašoma. Yra trys būdai:

1. Savininkas nutraukia portalo prenumeratos puslapyje (**/account/subscription**). Iki paskutinės dienos nutraukimą ten galima atšaukti.
2. Puslapis [Nutraukti sutartis čia](/lt/cancel-contract) veikia neprisijungus. Nuoroda į jį yra kiekvieno svetainės puslapio apačioje.
3. El. laiškas adresu [contact@rediacc.com](mailto:contact@rediacc.com).

Portalas ir puslapis gavimą iškart patvirtina el. laišku su data ir laiku. Pateikus pareiškimą puslapyje, paskyros savininkas taip pat gauna el. laišką su mygtuku, kuris jį įvykdo. Jei mygtukas nepaspaudžiamas, tai atlieka žmogus, o pareiškimas galioja nuo jo gavimo laiko.

Privatus asmuo taip pat gali per 14 dienų nenurodydamas priežasties atsisakyti užsakymo portale arba puslapyje [Atsisakyti sutarties](/lt/withdraw-contract). Sumokėti pinigai grąžinami banko pavedimu per 14 dienų. Už naudojimo dienas imamas mokestis tik tada, jei klientas užsakydamas paprašė pradėti nepasibaigus šioms 14 dienų. Paskyroje tada vėl galioja planas, buvęs prieš užsakymą. Po sutarties atsisakymo kitas to paties asmens planas pradeda galioti gavus mokėjimą.

## Licencijų patikra ir atnaujinimas

Prenumeratos arba vieno įrenginio būsena:

```bash
rdc plan status
rdc plan status -m <machine>
```

Vienos saugyklos licencijos atnaujinimas įrenginyje:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Parinkties `--repo` nuoroda turi būti randama vietinėje `rdc` konfigūracijoje. Jei saugykla rasta įrenginyje, bet jos nėra konfigūracijoje, tai pranešama kaip nesėkmė. Įdiegtos licencijos informaciją, įskaitant pratęsimo būseną, parodo `rdc machine status <machine> --licenses`.

## Bandomosios licencijos

Paskyros nustatymų skirtuke „Bandomosios licencijos“ (**/account/eval-licenses**) išvardytos organizacijai išduotos bandomosios licencijos, paprastai išduotos Rediacc partnerio, atliekančio koncepcijos patikrą. Kiekvienoje eilutėje rodomas leidimas, išdavimo data, galiojimo pabaiga su likusiomis dienomis ir būsena. **Atsisiųsti** įrašo aktyvios bandomosios licencijos failą ir pasibaigus galiojimui neveikia. Pasibaigus galiojimui licencija iš karto nustoja veikti. El. pašto įspėjimai siunčiami pagal nuostatą apie bandomosios licencijos galiojimo pabaigą puslapyje [Portalo pranešimai ir el. pašto pranešimai](/lt/docs/portal-notifications).

## Rekomenduokite ir uždirbkite

Kai programa atverta, verslo klientai portale randa puslapį **/account/refer**. Jame yra asmeninė nuoroda ir trumpas tekstas dalytis. Puslapyje nurodytas atlygis, t. y. suma, atimama iš sąskaitos, arba daugiau saugyklų, ir atlygį gali gauti ir pakviestasis. Jo taisyklėse nurodyta, kada atlygis suteikiamas ir ar yra riba. Atlygio nėra už paties kliento paskyras ar įmonę ir už pakviestąjį, kurį supažindino Rediacc partneris. Naują pakviestąjį pirmiausia gali patikrinti žmogus.

Iš sąskaitos atimama suma veikia dvejopai. Pakviestajam tai nuolaida, mažinanti kainą be PVM. Klientui, kuris pasidalijo nuoroda, tai atlygis: PVM skaičiuojamas nuo visos kainos, o atlygis atimamas iš bendros sumos. Sąskaitoje jis parodytas po bendra suma. Atlygio suma nustatyta JAV doleriais. Sąskaitoje eurais rodoma ta pati vertė eurais pagal eurų kainoraščio kursą. Jei sąskaita mažesnė, likutis prarandamas.

Klientas, apie Rediacc sužinojęs iš partnerio, prenumeratos puslapyje gali įvesti partnerio kodą. Ten rodomas laikotarpis skaičiuojamas nuo pirmosios įmonės registracijos, o ne kiekvienos paskyros. Tai nėra nuolaidos kodas.

## Susiję puslapiai

- [Įrenginiai ir klasteriai](/lt/docs/subscription-licensing-slots)
- [Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations)
- [Licencijų pratęsimas įrenginiuose](/lt/docs/subscription-licensing-renewal)
- [Licencijų grandinė ir delegavimas](/lt/docs/license-chain)
- [Diegimas savo serveriuose](/lt/docs/on-premise)
