---
title: "Partnerių klientai, sandoriai ir pasiūlymai"
description: "Kaip partneriai tvarko klientus ir bandomąsias licencijas, registruoja sandorius ir rengia pasiūlymus klientams."
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: lt
sourceHash: "8923f161751aa8d1"
---

# Partnerių klientai, sandoriai ir pasiūlymai

Šie puslapiai po **/account/partner** skirti partnerio komerciniam darbui: klientams, bandomosioms licencijoms, registruotiems sandoriams ir pasiūlymams.

## Klientai

Puslapyje **/account/partner/customers** išvardytos partnerio tvarkomos organizacijos, jų galima ieškoti pagal įmonę ar kontaktinį asmenį. Įvestas adresas nesukuria paskyros ir neišsiunčia el. laiško. Klientas susiejamas priimdamas nuorodą:

1. Pasirinkite **Pridėti klientą** ir įveskite įmonę, kontaktinio asmens vardą ir, jei norite, jo el. paštą. El. paštas yra tik pastaba.
2. Nukopijuokite portale parodytą nuorodą ir nusiųskite ją klientui. Ji veikia vieną kartą, iki parodytos datos.
3. Klientas atveria nuorodą, prisijungia su savo paskyra ir priima. Priimti gali tik kliento organizacijos savininkas.

Tada klientas rodomas kaip priėmęs, o ne laukiantis. Kol klientas laukia, **Sukurti naują nuorodą** panaikina senesnių nuorodų galiojimą, o kontaktinį el. paštą galima įrašyti ar pataisyti. Klientas priklauso tik vienam partneriui.

### Klaidingo priėmimo atšaukimas

Jei priėmė ne ta paskyra, partnerio administratorius atveria kliento puslapį ir pasirenka **Ne ta paskyra?**. Klientas vėl laukia, senos nuorodos nustoja veikti ir galima nusiųsti naują. Portalas tai atmeta, kol klientas turi aktyvią bandomąją licenciją (pirmiausia ją atšaukite), išduotą pasiūlymą (pirmiausia jį archyvuokite) arba galiojančią mokamą licenciją (kreipkitės į pagalbą). Pagalba taip pat tvarko klientą, kuris buvo susietas dar prieš atsirandant klientų nuorodoms.

## Bandomosios licencijos

Kliento puslapyje **/account/partner/customers/:id** rodomi kontaktiniai duomenys ir bandomosios licencijos. Toliau aprašytiems veiksmams reikia, kad klientas būtų priėmęs nuorodą.

- **Siųsti prisijungimo nuorodą** nusiunčia klientui el. laišką su prisijungimo nuoroda.
- **Išduoti bandomąją licenciją** skirta klientui, kuris rimtai svarsto Enterprise. Ji galioja pasirinktą dienų skaičių, bet ne daugiau nei didžiausias leidžiamas. Vienam klientui išduodama viena bandomoji licencija; per klaidą išduotą galima atšaukti per 24 valandas ir išduoti iš naujo. Partneriui taikoma riba, kiek jų gali galioti vienu metu.
- Kiekvieną licenciją galima atsisiųsti, dar kartą nusiųsti el. paštu arba atšaukti. Atšaukus klientas netenka prieigos.

Klientai savo bandomąją licenciją mato bandomųjų licencijų skirtuke, aprašytame puslapyje [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing).

## Sandoriai

Užregistravus sandorį, partnerio marža šiai pardavimo galimybei saugoma 90 dienų nuo sandorio patvirtinimo. Per tą laiką klientą gali laikyti tik viena patvirtinta registracija, o klientas atpažįstamas pagal įmonės domeną. Antrą registraciją vis tiek galima pateikti. Tada portalas praneša, kad yra patvirtinta, ir antrosios patvirtinti negalima, kol galioja pirmoji.

1. Atverkite **/account/partner/deals/new**.
2. Pasirinkite esamą klientą arba įveskite naują (įmonę ir domeną).
3. Įveskite vertę ir valiutą, numatomą sudarymo datą, kuri turi būti pakankamai toli, ir aprašymą. Pratęsimų kaip naujų sandorių registruoti negalima.
4. Pateikite tvirtinti.

Sąraše **/account/partner/deals** rodomas numeris, klientas, vertė, būsena ir apsaugos laikotarpis, galima filtruoti pagal būseną. Sandorio puslapyje **/account/partner/deals/:id** rodomas aprašymas, būsenų laiko juosta, apsaugos laikotarpis ir susieti pasiūlymai. Kol sandoris patvirtintas ir patenka į laikotarpį, susietiems pasiūlymams taikoma registruoto sandorio nuolaida. **Žymėti laimėtu** ir **Žymėti prarastu** veikia tik kol laikotarpis nepasibaigęs.

## Pasiūlymai

Puslapyje **/account/partner/offers** išvardyti pasiūlymai klientams su komercinio pasiūlymo numeriu, būsena ir paskutinio atnaujinimo data. **Naujas pasiūlymas** prašo pavadinimo ir kliento. Eilutę galima atverti, dubliuoti, išduotą archyvuoti arba juodraštį ištrinti.

Rengyklėje **/account/partner/offers/:id** yra skiltys **Parengimas**, **Apimtis** ir **Atsisakytos funkcijos**, po vieną kiekvienai paslaugai (mokymams, pagalbai, perkėlimui, atkūrimui ir saugumui), **Įtrauktos paslaugos** ir **Nuolaida**, o `/account/partner/offers/:id/:section` atveria vieną iš jų. Pakeitimai įrašomi automatiškai, o registruotas sandoris susiejamas skiltyje **Nuolaida**. **Išduoti pasiūlymą** užfiksuoja momentinę būseną, priskiria komercinio pasiūlymo numerį ir padaro pasiūlymą tik skaitomą.

Pasiūlymo dokumentas **/account/partner/offers/:id/proposal** yra klientui skirtas vaizdas. **Atsisiųsti PDF** sukuria siųstiną dokumentą.

## Įtrauktos paslaugos

Didelis sandoris atneša papildomų paslaugų be mokesčio: saugumo paketą, daugiau vietų viešuose grupiniuose mokymuose ir, didžiausiems sandoriams, pagalbą 24/7. Rengyklės skiltis **Įtrauktos paslaugos** rodo, kurias sandoris turi ir ko trūksta iki kitos. Rediacc komandos teikiamos paslaugos prasideda pasirašytoje sutartyje nurodytą dieną.

- Jos atsiranda savaime. Pasiūlymo dokumente kiekviena nurodyta su kainoraščio verte ir tuo, kas ją teikia.
- Slenkstis skaičiuojamas pagal sandorio kainoraščio vertę už visą laikotarpį. Partnerio nuosava nuolaida šios vertės nekeičia.
- Už jas moka ir jas teikia Rediacc. Partneris už jas nieko nemoka ir iš jų nieko neuždirba.
- Už didesnį paketą, kuris apima įtrauktąjį, mokamas tik skirtumas. Partneris tą skirtumą perka savo įprasta pirkimo kaina.

Galiojantį sertifikatą turintis partneris gali už Rediacc teikti saugumo paketą ar mokymų vietas už fiksuotą atlygį:

1. Išduokite pasiūlymą, atverkite skiltį **Įtrauktos paslaugos** ir pasirinkite **Prašyti teikti**. Abi šalys susitaria dėl kiekvieno užsakymo. Rediacc taip pat gali paprašyti partnerio. Toks prašymas rodomas puslapyje **Pasiūlymai**.
2. Kai abi šalys susitaria, pasiūlymo dokumente partneris įvardijamas kaip veikiantis Rediacc vardu. Partneris paslaugą suteikia per 90 dienų po užsakymo.
3. Klientui patvirtinus suteikimą, partneris išsiunčia savo sąskaitą faktūrą ir įveda jos numerį puslapyje **Pasiūlymai**. Rediacc sumoka per 30 dienų.

## Susiję puslapiai

- [Partnerių portalas](/lt/docs/partner-portal)
- [Partnerių administravimas](/lt/docs/admin-portal-partners)
