---
title: Organizacijos saugumas
description: Matykite, kurie nariai naudoja dviejų veiksnių autentifikavimą, reikalaukite jo visoje organizacijoje ir atkurkite sustabdyto nario prieigą.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: lt
sourceHash: "72a446ccf3fef951"
---

# Organizacijos saugumas

Portalo puslapyje „Organizacijos saugumas“ nustatomos apsaugos, galiojančios kiekvienam organizacijos nariui. Šiame puslapyje aprašoma narių dviejų veiksnių autentifikavimo būsena, visos organizacijos reikalavimas jį naudoti, portalo seansų, žetonų, agentų leidimų ir darbo be priežiūros laikotarpių ribos, pakvietimų domenai, privalomi saugumo laiškai, trys saugumo lygiai, kontrolinis sąrašas, sulaikyti pakeitimai ir atitikties eksportas.

## Narių dviejų veiksnių autentifikavimo būsena

Savininkai ir administratoriai puslapyje „Nariai“ mato stulpelį 2FA. Prie kiekvieno nario rodoma TOTP, „Prieigos raktas“ arba „Nėra“, o filtras **Be 2FA** išvardija tik narius, neturinčius nė vieno iš jų. Narys, kuris nėra savininkas ar administratorius, šio stulpelio nemato, o narių užklausos atsakyme šio lauko nėra.

Prieigos raktas, susietas su bet kuria nario konfigūracijos tapatybe, laikomas dviejų veiksnių autentifikavimu, kaip ir autentifikavimo programėlė.

## Atsarginiai kodai

Kai nustačius dviejų veiksnių autentifikavimą parodomi atsarginiai kodai, mygtuku **Kodus išsisaugojau** pažymima, kad narys juos išsaugojo. Iš naujo sugeneravus kodus patvirtinimas panaikinamas. Saugumo kontroliniame sąraše yra eilutė „Atsarginiai kodai išsaugoti“, atitinkanti šį patvirtinimą. Žr. [Paskyros saugumas ir API](/lt/docs/account-security).

## Reikalavimas naudoti dviejų veiksnių autentifikavimą

Savininkas arba administratorius puslapyje „Organizacijos saugumas“ įjungia **Reikalauti dviejų veiksnių autentifikavimo**, arba tai patvirtina prieigos raktu kortelėje [asistento pokalbyje](/lt/docs/ai-console#portal-settings-in-the-chat). Pakeitimui reikia trijų dalykų:

- Dviejų veiksnių autentifikavimo, įjungto pakeitimą atliekančiam asmeniui. Be jo užklausa atmetama.
- Padidintų teisių seanso.
- Lengvatinio laikotarpio nuo 1 iki 30 dienų, numatytoji reikšmė 14. Vėliau pakeitus laikotarpį, jau skaičiuojamas terminas nepasislenka.

Įjungus reikalavimą, terminas nustatomas kaip įjungimo momentas plius lengvatinis laikotarpis, ir puslapis šią datą parodo prieš patvirtinant pakeitimą. Organizacijoje, kuri šio nustatymo niekada nekeitė, reikalavimas išjungtas.

Kiekvienas pakeitimas įrašo įvykį `org.security.setting_changed` su sena ir nauja reikšme. Reikalavimo įjungimas ar lengvatinio laikotarpio sutrumpinimas įsigalioja iškart; išjungimas ar laikotarpio pailginimas silpnina organizacijos apsaugą, todėl toks pakeitimas sulaikomas, kol bus patvirtintas (žr. [Sulaikyti pakeitimai](#held-changes)).

## Lengvatinis laikotarpis ir prieigos sustabdymas

Kol reikalavimas įjungtas, kiekvienas narys yra vienoje iš trijų būsenų:

| Būsena | Reikšmė |
|---|---|
| Atitinka | Turi TOTP ar prieigos raktą arba yra savininkas. |
| Lengvatinis laikotarpis | Neturi nė vieno, o terminas dar nesuėjo. |
| Sustabdytas | Neturi nė vieno, o terminas suėjo. |

Narys, prisijungiantis prie organizacijos jau įjungus reikalavimą, gauna visą lengvatinį laikotarpį nuo prisijungimo dienos. Savininkai niekada nesustabdomi.

Sustabdymas galioja tik toje organizacijoje. Narystė, komandos ir duomenys išsaugomi, o tas pats asmuo turi visą prieigą organizacijose, kurios nereikalauja dviejų veiksnių autentifikavimo. Sustabdyto nario kiekviena šios organizacijos užklausa (portalo puslapiai, konfigūracijos, API žetonai ir agentų leidimai) atmetama su `ORG_TWO_FACTOR_REQUIRED`. Prisijungimas, paskyros nustatymai, dviejų veiksnių autentifikavimo sąranka, organizacijų sąrašas, organizacijos perjungimas ir pasitraukimas iš organizacijos lieka prieinami.

Portale sustabdytas narys mato sąrankos ekraną su nuoroda į paskyros nustatymus. CLI komanda sustoja ir parodo eilutę su organizacijos pavadinimu ir sąrankos URL.

## Priminimo laiškai

Nariai be dviejų veiksnių autentifikavimo gauna laišką įjungus reikalavimą ir dar kartą likus 7, 3 ir 1 dienai iki termino. Kai lengvatinis laikotarpis yra 7 dienos ar trumpesnis, praleidžiamas įjungimo laiškas ir priminimai, kurių laikas būtų buvęs anksčiau: pirmasis laiškas atitinka tą intervalą, į kurį patenka įjungimas, t. y. 7 dienų priminimas, kai laikotarpis 4-7 dienos, 3 dienų priminimas, kai 2-3 dienos, ir 1 dienos priminimas, kai 1 diena. Suėjus terminui išsiunčiamas vienas pranešimas apie sustabdymą. Savininkai ir administratoriai terminui suėjus gauna vieną suvestinę su sustabdytų narių vardais. Kiekvienas laiškas siunčiamas vieną kartą.

## Prieigos atkūrimas

Sustabdytas narys paskyros nustatymuose įjungia TOTP arba prideda prieigos raktą. Prieiga grąžinama nuo kitos užklausos, iš naujo prisijungti nereikia. Tuo pačiu momentu vėl pradeda veikti to nario žetonai ir agentų leidimai.

Organizacijos, reikalaujančios dviejų veiksnių autentifikavimo, savininkas negali jo išjungti savo paskyroje. Pirmiausia išjunkite reikalavimą.

Išjungus reikalavimą, terminas panaikinamas.

## Seansų ribos

Kortelė „Portalo seansų ribos“ apriboja, kiek trunka portalo seansas:

- **Neveiklumo riba.** Nuo 15 iki 10 080 minučių be klavišo paspaudimo ar žymeklio judesio. Atverto skirtuko foninės užklausos veikla nelaikomos.
- **Seanso trukmė.** Nuo 1 iki 8 760 valandų po prisijungimo, nesvarbu, ar seansas naudojamas.

Pagal numatytuosius nustatymus abi ribos išjungtos, o tuščias laukas ribą išjungia. Kelių organizacijų nariui galioja griežčiausia riba iš visų.

Portalas seansą atnaujina ne rečiau kaip kas 15 minučių, ir kiekvieną kartą patikrinamos abi ribos. Ribą viršijęs seansas baigiamas, prisijungimo puslapyje nurodoma priežastis (neveiklumas arba trukmė) ir įrašomas įvykis `auth.session.expired`. CLI prisijungimai yra API žetonai, todėl jiems galioja toliau aprašyta žetonų riba.

## Žetonų, leidimų ir darbo be priežiūros ribos

Kortelėje „Žetonų, leidimų ir darbo be priežiūros ribos“ nustatoma, kiek ilgiausiai organizacijoje gali galioti kiekvieni prisijungimo duomenys:

| Riba | Intervalas | Numatytoji reikšmė |
|---|---|---|
| API žetono maksimumas | 1-365 dienos | 365 dienos |
| Kiekvienas API žetonas turi turėti galiojimo pabaigą | įjungta arba išjungta | išjungta |
| Agento leidimo maksimumas | 1-30 dienų | 30 dienų |
| Darbo be priežiūros laikotarpio maksimumas | 0-24 valandos, 0 reiškia išjungta | 24 valandos |

Ribą viršijanti užklausa atmetama su `ORG_TTL_FLOOR`, nurodant maksimumą: per ilgai galiojantis API žetonas, žetonas be galiojimo pabaigos, kai ji privaloma, per ilgai galiojantis agento leidimas arba už maksimumą ilgesnis darbo be priežiūros laikotarpis. Naujas agento leidimas galioja 7 dienas arba maksimumą, jei šis trumpesnis. Kai maksimumas yra 0 valandų, atmetamas kiekvienas darbo be priežiūros laikotarpis. CLI prisijungimo žetonas baigia galioti ne vėliau kaip suėjus API žetono maksimumui.

Sumažinus ribą, sutrumpinama ir tai, kas jau išduota. Kiekvienas ilgiau galiojantis API žetonas ir agento leidimas baigs galioti praėjus naujam maksimumui nuo dabar, o atviras darbo be priežiūros laikotarpis baigsis nuo jo pradžios praėjus naujam maksimumui. Pareikalavus galiojimo pabaigos, kiekvienas jos neturintis žetonas ją gauna: maksimumas skaičiuojant nuo dabar. Galiojimas niekada nepailginamas.

## Pakvietimų domenai

Kortelė „Pakvietimų domenai“ apriboja, kas gali tapti organizacijos nariu. Kai sąrašas nustatytas, pakvietimas į jame nenumatytą adresą atmetamas, taip pat atmetamas ir pakvietimo priėmimas tokiu adresu; abiem atvejais su `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` leidžia tik example.com adresus.
- `*.example.com` leidžia subdomenus, pavyzdžiui, `eu.example.com`, bet ne patį example.com ir ne panašiai atrodantį domeną, pavyzdžiui, `example.com.evil.io`.
- Lyginant didžiosios ir mažosios raidės neskiriamos.

Tuščias sąrašas leidžia bet kurį domeną, tai numatytoji reikšmė. Esami nariai, neatitinkantys sąrašo, lieka nariais, o partnerių pakvietimai netikrinami.

## Privalomi saugumo laiškai

Penkis saugumo laiškus kiekvienas naudotojas gali įsijungti arba išsijungti: prisijungimas nauju įrenginiu, patvirtintas įrenginio kodas, sukurtas API žetonas, užblokavimas dėl nepavykusių prisijungimų ir atšauktas seansas. Organizacija bet kurį iš jų gali padaryti privalomą. Jų atsisakęs narys privalomą laišką vis tiek gauna, o puslapyje „Pranešimų nustatymai“ jo jungiklis rodomas užrakintas su to reikalaujančios organizacijos pavadinimu. Tokiai organizacijai nepriklausantis naudotojas renkasi pats.

## Saugumo lygiai

Kortelėje „Saugumo lygis“ siūlomi trys parengti rinkiniai. „Standartinis“ yra tai, ką organizacija turi nieko nepakeitusi, išskyrus dviejų veiksnių autentifikavimo lengvatinį laikotarpį, kuris prasideda nuo 14 dienų. „Sustiprintas“ ir „Griežtas“ toliau nurodytiems nustatymams nustato griežtesnę žemiausią ribą. Reikšmės parodytos taip, kaip jas įrašo atitikties eksportas: `off` reiškia, kad ribos nėra, `none` yra tuščias sąrašas, o `≤ 60` yra viršutinė riba minutėmis.

| Nustatymas | Eksporto raktas | Standartinis | Sustiprintas | Griežtas |
|---|---|---|---|---|
| Reikalauti dviejų veiksnių autentifikavimo | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Dviejų veiksnių autentifikavimo lengvatinis laikotarpis (dienos) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Seanso neveiklumo riba (minutės) | `session.idleMinutes` | `off` | `720` | `60` |
| Seanso trukmė (valandos) | `session.absoluteHours` | `off` | `168` | `24` |
| API žetono maksimumas (dienos) | `token.apiMaxDays` | `365` | `90` | `30` |
| API žetonai turi turėti galiojimo pabaigą | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Agento leidimo maksimumas (dienos) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Darbo be priežiūros laikotarpio maksimumas (valandos) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Privalomi saugumo laiškai | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Duomenų saugyklos neveiklumo užrakto maksimumas (minutės) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Patvirtinimo lango maksimumas (minutės) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Leisti rizikingai | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Pakviesti iš naujo pakeitus raktą | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Papildomo patvirtinimo minimumas | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Išjungti DI režimai | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH leidimo terminas (dienos) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Saugyklos perėmimas kitos organizacijos | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Saugyklos perėmimo nustatymas nurodo, kaip kita mokama organizacija gali perimti su šia organizacija susietą saugyklą: įrodžius saugyklos raktą ir po to suteikiant 7 ar 30 dienų prieštarauti, arba tik su savininko ar pagalbos tarnybos patvirtinimu. Perėmimas įrodant raktą dar negalimas, todėl šiandien bet kuriame lygyje perkėlimui reikia šio patvirtinimo.

Lygiai „Sustiprintas“ ir „Griežtas“ taip pat padaro kai kuriuos saugumo laiškus privalomus. Konfigūracijų duomenų saugyklos nustatymai taikomi tik ją turinčiai organizacijai. Parengtas rinkinys niekada neliečia kontrolinio sąrašo apsaugų, pavyzdžiui, prieigos rakto reikalavimo ar saugumo kontaktinio asmens.

## Pasirinktinis lygis ir atitiktis

Kortelėje rodoma dabartinė žyma ir tai, ką organizacija atitinka. „Atitinka“ yra aukščiausias lygis, kurio visas žemiausias ribas tenkina dabartinės reikšmės. Žyma yra pritaikytas lygis, kol tenkinama kiekviena jo riba. Pakeitus nustatymą į laisvesnį nei pritaikyto lygio riba, žyma tampa „Pasirinktinis“, o sugriežtinus nustatymą daugiau, nei reikalauja lygis, žyma nesikeičia. Esant „Pasirinktinis“, kiekvieną nustatymą galima keisti atskirai.

Organizacijai, niekada netaikiusiai lygio, vieną kartą priskiriamas tas, kurį ji atitinka; niekas, ką ji nustatė, nesikeičia.

## Peržiūra ir pritaikymas

Pasirinkus lygį, prieš ką nors keičiant parodoma peržiūra: kiekvienas keičiamas nustatymas su sena ir nauja reikšme ir poveikis:

- nariai be dviejų veiksnių autentifikavimo ir jiems suteikiamas lengvatinis laikotarpis;
- seansai, kurie baigsis per kitą atnaujinimą, ir jų nariai;
- sutrumpinami API žetonai ir agentų leidimai bei pasibaigiantys darbo be priežiūros laikotarpiai;
- nariai, kurių atsisakyti laiškai taps privalomi;
- apribojami narių pasirinkti neveiklumo užrakto laikai.

Patvirtinus pritaikomas būtent peržiūrėtas planas, ir tam reikia padidintų teisių seanso. Jei po peržiūros kuri nors reikšmė pasikeitė, pritaikymas atmetamas su `LEVEL_PREVIEW_STALE` ir reikia naujos peržiūros. Kiekvienas planu griežtinamas nustatymas įsigalioja iškart; laisvinami nustatymai laukia kartu kaip vienas sulaikytas pakeitimas. Papildomo patvirtinimo minimumas ir DI režimų sąrašas priklauso užšifruotai konfigūracijos politikai, kurios serveris negali įrašyti, todėl pritaikius lygį jie laukia, kol bus įrašyti iš atrakintos konfigūracijų duomenų saugyklos. Lygis įrašomas tik pritaikius jį visą: kol kuris nors veiksmas laukia ar pakeitimas sulaikytas, žyma toliau atitinka anksčiau įrašytą lygį (žr. [Pasirinktinis lygis ir atitiktis](#custom-and-meets)), o pritaikius lygį dar kartą, kai ši dalis jau įsigaliojusi, jis įrašomas.

## Saugumo kontrolinis sąrašas

Kortelėje „Saugumo kontrolinis sąrašas“ išvardytos apsaugos, kurių parengti rinkiniai niekada nenustato; kiekviena turi būseną ir, kol neįvykdyta, nuorodą taisyti:

- prieigos raktas, reikalaujamas konfigūracijų duomenų saugyklai atrakinti;
- atskiras tvirtinimo raktas;
- komandų izoliavimas ir jo vykdymo užtikrinimas įrenginyje;
- saugumo kontaktinis asmuo;
- savininko prieigos atkūrimas: antras savininkas ar administratorius arba savininko turima atkūrimo rinkinio vieta;
- atsarginiai kodai, išsaugoti savininko ir kiekvieno autentifikavimo programėlę naudojančio administratoriaus;
- dviejų veiksnių autentifikavimas kiekvienam savininkui ir administratoriui;
- nustatyti pakvietimų domenai.

Eilutė gali būti įvykdyta, dar neatlikta, dar neprieinama (apsauga, kurios Rediacc kol kas nesiūlo, pavyzdžiui, IP adresų leidžiamasis sąrašas ar audito eksportas) arba netaikoma (konfigūracijų duomenų saugyklos eilutė organizacijoje, kuri tokios neturi, arba komandų izoliacija organizacijoje, kuri niekada prie jos neperėjo, nes šioje versijoje perėjimas neprieinamas). [Bendrasis prisijungimas](/lt/docs/single-sign-on), SCIM ir patvirtinti domenai yra neprivalomi: kiekvienas įvykdytas, kai tik naudojamas, iki tol netaikomas ir įverčio nekeičia. Įvertis yra įvykdytų punktų svorio dalis nuo taikomų punktų svorio, skalėje iki 100, skaičiuojant eilutes ir visus lygių nustatymus; lygio nustatymas laikomas įvykdytu, kai atitinka „Sustiprintas“ ribą arba yra griežtesnis.

## Sulaikyti pakeitimai

Pakeitimas, laisvinantis lygio nustatymą, neįsigalioja iškart, nesvarbu, kuriame puslapyje jis atliekamas: organizacijos nustatymuose, konfigūracijų duomenų saugyklos seanso, patvirtinimo ir SSH leidimo nustatymuose, „Leisti rizikingai“, pakartotinio pakvietimo jungiklyje, politikos įraše ar pritaikant lygį. Taip pat sulaikomi dviejų rūšių lygio neturintys nustatymai: jungiklis, draudžiantis prijungtiems DI trinti, ir ribos, kas gali pasiekti programas. Atsakymas yra HTTP 202 su nepakeistomis reikšmėmis, o kortelėje „Laukiantys saugumo pakeitimai“ pakeitimas įtraukiamas į sąrašą.

- Antras savininkas ar administratorius (ne tas, kuris pakeitimą pasiūlė) patvirtina jį su dviejų veiksnių autentifikavimu ir padidintų teisių seansu, ir jis įsigalioja iškart.
- Organizacijoje be antro savininko ar administratoriaus pakeitimas pritaikomas po 24 valandų, nebent savininkas ar administratorius jį anksčiau atšaukia.
- Sulaikytas pakeitimas po 7 dienų nustoja galioti ir nieko nepakeičia.

Sugriežtinimas įsigalioja iškart. Prieigos rakto reikalavimas, atskiras tvirtinimo raktas ir pakvietimų domenai abiem atvejais įsigalioja iškart. Norint pasiūlyti bet kokį pakeitimą, pačiam siūlančiajam reikia dviejų veiksnių autentifikavimo.

## Įspėjimai apie nuokrypį

Kai įsigalioja apsaugą silpninantis pakeitimas arba žyma tampa „Pasirinktinis“, įvykyje `org.security.posture_drift` įrašoma sena ir nauja žyma, nustatymai, keitęs ir patvirtinęs asmenys. Kiekvienas savininkas gauna pranešimą, o kiekvienas savininkas ir saugumo kontaktinis asmuo gauna laišką. Šis įspėjimas privalomas: jokia pranešimų nuostata jo neišjungia.

## Atitikties eksportas

Kortelėje „Atitikties eksportas“ savininkai ir administratoriai atsisiunčia JSON arba CSV failą: po vieną eilutę kiekvienam nustatymui su dabartine reikšme, reikšme kiekviename lygyje, žyma ir atitiktimi, SOC 2 ir ISO 27001 kontrolės priemonėmis ir paskutiniu pakeitimu su jį atlikusiu ir patvirtinusiu asmeniu, o toliau kontrolinio sąrašo eilutes ir įvertį. Kiekvienas atsisiuntimas įrašo įvykį `org.security.exported`. Puslapiuose [SOC 2](/lt/docs/legal-soc2) ir [ISO 27001](/lt/docs/legal-iso27001) kiekvienas eksporto raktas susietas su jo kontrolės priemonėmis.
