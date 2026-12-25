---
title: Partnerių portalas
description: Perpardavėjų partnerių puslapiai, rekomendavimo programa, prekybos agentų sritis, uždarbis ir lyderių lentelė.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: lt
sourceHash: "4b54a5a125460a9c"
---

# Partnerių portalas

Partnerių portalas yra žiniatinklio portalo dalis Rediacc partnerių programos nariams, adresu **/account/partner**. Jame prisijungiama prie programos, įgyjami sertifikatai, valdomi klientai ir bandomosios licencijos, registruojami sandoriai ir rengiami pasiūlymai. Žmogus, priklausantis ir programai, ir įprastai paskyrai, prisijungdamas pasirenka vieną ir gali perjungti šoninėje juostoje. Programai nepriklausanti paskyra mato pranešimą, kad reikia partnerio prieigos. Klientai, sandoriai ir pasiūlymai aprašyti puslapyje [Partnerių klientai, sandoriai ir pasiūlymai](/lt/docs/partner-portal-customers).

Rekomendavimo programa ir prekybos agento vaidmuo turi atskirus puslapius adresu **/account/partner-program**, aprašytus pradedant skyriumi [Prisijunkite prie rekomendavimo programos](#join-the-referral-program). Šie puslapiai rodomi, kai programa atvira.

## Prisijunkite prie programos

1. Atverkite nuorodą iš pakvietimo laiško. Ji veda į **/account/partner/invite/accept**.
2. Nuoroda prijungia prie partnerio organizacijos ir veda toliau į portalą.

Jei nuorodoje nėra kodo, ji nebegalioja arba jau panaudota, parodomas paaiškinimas. Partnerio administratorius gali atsiųsti naują pakvietimą. Šis pakvietimas skirtas perpardavėjų programai. Prie rekomendavimo programos prisijungiama portale.

## Apžvalga, komanda ir profilis

| Puslapis | Kelias | Paskirtis |
|---|---|---|
| Apžvalga | `/account/partner` | Lygio pažanga su kito lygio reikalavimais, įspėjimas, kai sertifikatai baigs galioti per 30 dienų, naujausi sandoriai, pasiekimai ir pratybų serija |
| Komanda | `/account/partner/team` | Nariai ir laukiantys pakvietimai. Partnerio administratoriai gali pakviesti narį darbo el. paštu (**Pakviesti narį**), jį pašalinti (**Pašalinti**) ir atšaukti pakvietimą (**Atšaukti**). Kiti nariai mato tik sąrašą |
| Viešas profilis | `/account/partner/profile` | Įrašas viešame partnerių paieškos kataloge. Įtraukimas pasirenkamas savo noru. Laukai: rodomas pavadinimas, aprašymas, logotipo URL, šalys, kalbos ir paslaugos. **Įrašyti** juos išsaugo |
| Sutartis | `/account/partner/agreement` | Perpardavėjo sutartis anglų ir vokiečių kalbomis: skaityti, pasirašyti ir atsisiųsti. Puslapis atsiranda, kai Rediacc jį atveria. Pasirašyti gali tik organizacijos savininkas arba administratorius, o be parašo viskas veikia toliau |

Kiekvieną įrašą tvirtina administratorius, o pakeitus bet kurį viešą lauką, įrašas vėl siunčiamas tvirtinti. Redaguoti gali tik partnerio administratorius.

## Įgykite sertifikatą

1. Atverkite **/account/partner/study**. Trys kryptys (pardavimų, techninė ir klasterių) yra modulių sekos.
2. Atverkite modulį. Jo pamokoje yra interaktyvios užduotys, o **Žymėti baigtu** tampa prieinama išbandžius visas.
3. Baigus visus krypties modulius, kitas žingsnis yra **Laikyti egzaminą**.
4. Atverkite **/account/partner/exam/:track** ir pasirinkite **Pradėti egzaminą**. Egzamine yra 20 klausimų, trukmė 30 minučių. **Pateikti egzaminą** įvertina jį.
5. Surinkus 10 ar daugiau balų egzaminas išlaikytas ir išduodamas standartinis sertifikatas. Surinkus 17 ar daugiau balų išduodamas Pro sertifikatas. Neišlaikius egzamino, rezultatų rodinyje rekomenduojami moduliai, kuriuos verta pakartoti.

Kasdienėse pratybose adresu **/account/partner/drill** pateikiami penki klausimai per dieną, laikas neribojamas. Už neteisingą atsakymą nieko neprarandama, po kiekvieno atsakymo pateikiamas paaiškinimas, o santraukoje rodoma dabartinė ir ilgiausia serija.

## Sertifikatai

Puslapyje **/account/partner/certificates** išvardyti sertifikatai su numeriu, turėtoju, kryptimi, datomis ir būsena. **Atsisiųsti PDF** išsaugo sertifikatą, o **Kopijuoti patikros nuorodą** pateikia nuorodą, kurią gali atverti bet kas. Pagal pratęsimo datas rodomi įspėjimai apžvalgoje.

Viešame puslapyje **/account/verify** tikrinamas sertifikato numeris, o **/account/verify/:certificateNumber** atveria rezultatą tiesiogiai. Prisijungti nereikia. Rodomas turėtojas, kryptis, programa, būsena ir datos arba pranešama, kad numeris nerastas.

## Pardavimo pagalba

Rodyklėje adresu **/account/partner/enablement** surinktos pokalbių tezės ir gairės: kas yra Rediacc, trumpas prisistatymas, pagrindinės galimybės, pirmojo susitikimo gairės, atsakymai į prieštaravimus, konkurencinė padėtis, sprendimo parinkiklis, produktas ir paslaugos bei kainodaros paaiškinimas. Kiekviena tema atsiveria adresu **/account/partner/enablement/:slug**.

## Prisijunkite prie rekomendavimo programos

Kai programa atvira, organizacija gali tapti rekomenduojančiu partneriu adresu **/account/partner-program/join**. Paraišką gali teikti tik organizacijos savininkas arba administratorius. Puslapis veda per penkis žingsnius:

1. **Šalis**: kur įregistruotas verslas ir iš kurios šalies daugiausia atliekamas partnerio darbas, taip pat verslo pobūdis, savarankiškai dirbantis asmuo ar įmonė. Abi šalys turi būti atviros. Jei kuri nors neatvira, puslapis tai pasako, ir tada niekas neįrašoma. Kai kurios šalys prašo patvirtinimo arba registro kodo. Puslapyje parodoma, kas ten taikoma, o atsakymai tampa sutarties dalimi.
2. **Įmonė**: pavadinimas, svetainė ir PVM mokėtojo kodas arba įmonės kodas.
3. **Jūsų uždarbis**: atlygių lentelė, premija, riba ir taisyklės viename puslapyje su galiojančiomis sumomis.
4. **Taisyklės**: penki trumpi klausimai, kuriuos galima bandyti tiek kartų, kiek reikia.
5. **Sutartis**: vardas, pareigos ir teisės pasirašyti patvirtinimas. Portalas pirmiausia gali paprašyti patvirtinti tapatybę.

Sutartis turi anglišką ir vokišką tekstą, o jungiklis parodo vieną arba kitą. Abu pasirašomi kartu, ir abu yra viename PDF. Pirmenybę turi angliškas tekstas. Jei vokiškas tekstas partneriui palankesnis, partneris gali juo remtis. Šalia parašo yra vienas į sutartį neįeinantis klausimas: ar [lyderių lentelėje](#leaderboard-and-leaving-it) gali būti rodomas pavadinimas. Iš anksto niekas nepažymėta, o pasirašyti galima ir atsakius „taip“, ir „ne“.

Paraiška gali laukti, pavyzdžiui, kol ją peržiūrės žmogus, kol atsiras laisva partnerio vieta arba kol bus patikrintas PVM mokėtojo kodas. Puslapyje nurodoma priežastis ir kitas žingsnis. Atmestos paraiškos atveju rodoma, ką parašė peržiūrėjęs asmuo ir kada galima teikti naują paraišką. Pasirašius pasveikinimo puslapyje rodoma asmeninė nuoroda ir kodas bei pasiūloma atsisiųsti pasirašytą sutartį. Partneris, kurio sutartis baigėsi, gali vėl prisijungti iš pradžios puslapio. Patikros atliekamos iš naujo, o jei ankstesnę sutartį nutraukė Rediacc arba jos istoriją reikia peržiūrėti, pirmiausia sprendžia žmogus.

## Rekomendavimo pradžios puslapis ir nuoroda

Puslapis **/account/partner-program** yra rekomenduojančio partnerio pradžios puslapis. Jame rodoma asmeninė nuoroda ir kodas su kopijavimo mygtukais bei paruošta žinutė, kurioje atvirai pasakyta, kad siuntėjui už tai mokama. Partneris tai pasako visur, kur dalijasi nuoroda ar kodu, nesiunčia neprašytų reklaminių el. laiškų ir neskambina nepažįstamiems. Šį puslapį mato tik organizacijos savininkas arba administratorius. Atlygiai bei įspėjimo ir išmokėjimo taisyklės imami iš pasirašytos sutarties versijos, todėl naujos sumos partneriui pradedamos taikyti tik po naujo parašo. Reklamjuostėje prašoma to parašo, o pasirašytas kopijas galima atsisiųsti čia.

Įmonė įskaitoma, kai ji užsiregistruoja per nuorodą arba įveda kodą savo prenumeratos puslapyje. Kodas priimamas per portale ten nurodytą laikotarpį, skaičiuojamą nuo pirmosios tos įmonės registracijos, ir tik prieš jos pirmąjį mokėjimą. Įmonė laikoma vienu klientu, net jei turi kelias paskyras, pavyzdžiui, su tuo pačiu savininku, verslo el. pašto domenu ar PVM mokėtojo kodu. Jei vieną įmonę rekomenduoja du partneriai, įskaitoma ankstesnė rekomendacija. Klientas mato pranešimą, kuriame įvardytas partneris. Rekomendacijų sąraše rodoma būsena ir iki šiol uždirbtas atlygis, be privačių kliento duomenų.

| Būsena | Reikšmė |
|---|---|
| Užsiregistravo | Klientas turi paskyrą. Kol kas nieko neuždirbta |
| Nupirko | Yra užsakymas. Atlygis priklauso nuo mokėjimo |
| Moka | Klientas moka dalimis, o atlygis auga su kiekvienu mokėjimu |
| Sumokėjo | Klientas sumokėjo |
| Neįskaičiuota | Atlygio nėra. Eilutėje nurodyta priežastis, pavyzdžiui, kad pirmas buvo kitas partneris |

Pristabdyta ar pasibaigusi partnerio paskyra išlaiko savo sąrašą, o puslapyje paaiškinta, ką tai reiškia nuorodai.

Kai kurios rekomendacijos negali duoti atlygio, nes partneris turi pareigą ir klientui. Todėl prieš pirmąjį mokėjimą puslapyje užduodami keli klausimai, pavyzdžiui, ar partneris sprendžia dėl pirkimo kliento vardu arba už atlygį jam pataria. Atsakymas „taip“ nėra kaltinimas. Jį peržiūri žmogus ir pasikalba su partneriu. Pasikeitus aplinkybėms, atsakymus galima pateikti iš naujo. Kartą per metus puslapyje taip pat klausiama, ar didžioji verslo pajamų dalis gaunama iš Rediacc. Dėl šio atsakymo joks atlygis neprarandamas.

## Uždarbis ir išrašai

Puslapyje **/account/partner-program/earnings** rodoma, kas uždirbta, kas bus įtraukta į kitą išrašą, kas perkelta ir kas išmokėta, bei kito išrašo data. Kiekvienam mėnesiui parengiamas vienas išrašas, o pinigai gaunami vėliausiai paskutinę kito mėnesio dieną. Kiekvieną išrašą galima peržiūrėti arba atsisiųsti PDF formatu, o pataisymas nurodomas su priežastimi.

Atlygiai apskaičiuojami JAV doleriais, o išmokami eurais. Išraše naudojamas paskutinis Europos Centrinio Banko kursas iki jo dienos. Po to suma eurais nebesikeičia.

Rekomenduojančiam partneriui suma, mažesnė už puslapyje nurodytą mažiausią išmoką, perkeliama ir neprarandama. Ji išmokama bent kartą per metus su gruodžio išrašu arba su kitu išrašu, jei partneris to paprašo puslapyje. Prekybos agentui mažiausios sumos nėra.

Kai klientas atgauna pinigus, rekomenduojančio partnerio atlygis gali būti mažesnis. Už vieną klientą jis niekada neviršija nustatytos Rediacc pasiliekamų pinigų dalies. Ši dalis nurodyta sutartyje, ir nedidelis pinigų grąžinimas dažnai nieko nepakeičia. Išraše rodoma, kas gauta, grąžinta ir pasilikta, ir koks tada gali būti didžiausias atlygis. Prekybos agento komisiniai sumažėja tik tada, kai grąžinimo priežastis nebuvo susijusi su Rediacc.

Kiekvienas išrašas kartu yra ir sąskaita faktūra, nebent partneris puslapyje „Uždarbis“ pasirenka siųsti savo sąskaitas faktūras. Tada nuo kito išrašo partneris siunčia sąskaitą faktūrą PDF formatu adresu contact@rediacc.com ir išrašo puslapyje įrašo jos numerį. Mokėjimas laukia šio numerio.

Išraše mygtukas **Kažkas ne taip** iki jame nurodytos datos, taip pat ir po mokėjimo, nusiunčia trumpą žinutę žmogui. Jis nesustabdo išraše nurodytos sumos mokėjimo. Atsakymo laukia tik ta dalis, dėl kurios klausiama.

**Prieštarauti sąskaitai** yra kitas veiksmas, ir dėl neteisingos sumos jo nereikia. Teisės aktai leidžia partneriui prieštarauti išrašui kaip sąskaitai faktūrai. Tada dokumentas iš karto nebėra sąskaita faktūra, o puslapyje to atšaukti negalima. Suma vis tiek išmokama. Partneris išrašo savo sąskaitą faktūrą ir išrašo puslapyje įrašo jos numerį.

## Mokesčių ir išmokų duomenys

Puslapio „Uždarbis“ kortelėje laikomas juridinis pavadinimas, adresas ir šalis, PVM mokėtojo kodas arba mokesčių mokėtojo numeris, ar taikomas PVM, sąskaitos turėtojas, IBAN ir neprivalomas BIC. Išmokai reikia, kad šie duomenys būtų išsamūs. Įrašant prašoma patvirtinti tapatybę. Po to rodomi tik paskutiniai keturi mokesčių numerio ir IBAN simboliai, o tuščias paliktas laukas išlaiko įrašytą reikšmę. Kiekvieną kartą pakeitus banko sąskaitą ar jos turėtoją, organizacijos savininkams ir administratoriams išsiunčiamas el. laiškas.

Banko sąskaita turi būti paties partnerio arba jo įmonės vardu. Sąskaitą kitu vardu pirmiausia peržiūri Rediacc darbuotojas, o partneris gauna el. laišką. Pinigai lieka partnerio. Pirmasis mokėjimas į naują sąskaitą laukia mažiausiai dvi ir daugiausiai septynias dienas, o prieš jį išsiunčiant Rediacc paskambina partneriui. Taip apsaugomi partnerio pinigai.

## Skaičiuoklė

Puslapyje **/account/partner-program/calculator** rodoma, kiek atlygio duoda užsakymas. Įvedamas planas, licencijų skaičius, mėnesinis ar metinis atsiskaitymas ir, jei yra, nuolaida. Rezultate pateikiama pirmųjų metų kaina, atlygis ir didžiausia suma, kurią užsakymas gali duoti. Rekomenduojantis partneris mato ir premijos lygius. Abu vaidmenis turintis partneris pasirenka, kurį rodyti. Perpardavėjai savo pasiūlymus įkainoja pasiūlymų rengyklėje. Sutartį pasirašęs partneris mato pasirašytos sutarties versijos sumas. Didelį rekomenduoto kliento užsakymą Rediacc parduoda tiesiogiai ir moka didžiausią atlygį, nebent tą klientą pirma užregistravo perpardavėjas.

## Prekybos agentai

Prekybos agentai prisijungia pagal pakvietimą. Puslapyje **/account/partner-program/agent** rodomas dabartinis žingsnis:

1. **Teikti paraišką** nurodant darbuotojų skaičių ir kur jį galima patikrinti, kaip tampama agentu (rekomenduojantis partneris, kurio klientai sumokėjo, arba jau įsitvirtinusi įmonė), dvi šalis su jų klausimais, įmonės duomenis, kelis klausimus apie patirtį ir rekomendacijų davėjus. Agentai yra įmonės, turinčios bent 3 darbuotojus. Mažesnis verslas mato kelią į rekomendavimo programą, ir niekas neįrašoma. Kiekvieną paraišką skaito žmogus.
2. Atlikite [pokalbį](#agent-interview).
3. Iki nurodytos datos priimkite pakvietimą: perskaitykite ir pasirašykite sutartį. Tada pasirašo ir Rediacc, ir PDF galima atsisiųsti. Dvi kalbos ir klausimas dėl pavadinimo veikia taip pat kaip [rekomendavimo programoje](#join-the-referral-program).

Aktyvus agentas randa kortelę su asmenine nuoroda ir kodu, uždarbį, nuorodas į išrašus ir skaičiuoklę, klientus, medžiagą, kurią verta perskaityti prieš kalbantis su klientais, ir sutartį. Pasirašytas kopijas galima atsisiųsti. Kartą per metus trumpu pareiškimu patvirtinama, kad darbas tebėra savarankiškas. Nauja sutarties versija rodoma perskaityti ir pasirašyti.

Kartais klientas ateina dėl agento darbo, bet be nuorodos ar kodo, arba prisidėjo ir kiti. Agentas apie tokį klientą gali pranešti tame pačiame puslapyje, taip pat ir pasibaigus sutarčiai. Prašoma nurodyti pavadinimą, paskyros el. pašto adresą, pirmojo kontakto dieną ir ką agentas padarė. Prieš siųsdamas pranešimą, agentas apie jį pasako kontaktiniam asmeniui pas klientą. Žmogus priima sprendimą ir nurodo priežastį. Jei klientas priskirtas kitam partneriui, agentas gali gauti dalį.

## Agento pokalbis

Puslapis **/account/partner-program/interview** skirtas pakviestam kandidatui, o nuoroda į jį yra agento puslapyje. Pasveikinimo puslapyje paaiškinama, kas vyks, o prieš pirmąjį klausimą pateikiamas sutikimo tekstas. Atsakyti galima žodžiu arba raštu. Abiem būdais klausimai tie patys ir vertinami vienodai.

Pokalbyje su kandidatu kalbasi DI, o ne žmogus. Pirmiausia patikrinamas mikrofonas, o pokalbį galima bet kada sustabdyti ir tęsti raštu. Rašomas juodraštis išsaugomas rašant, o išsiųstų atsakymų pakeisti negalima.

Atsakymus skaito ir sprendimą priima žmogus. Balų nėra. Atsakymai saugomi kaip tekstas iki puslapyje nurodytos datos, o garsas nesaugomas. Tame pačiame puslapyje juos galima atsisiųsti arba ištrinti. Jei sprendimas dėl paraiškos dar nepriimtas, ji grįžta žmogui, kuris gali pakviesti kandidatą į naują pokalbį. Po pokalbio žodžiu kandidatas iki sprendimo gali perskaityti užrašytą tekstą ir nurodyti, kas jame neteisinga.

## Pranešimas apie nutraukimą

Pasirašytą sutartį gali nutraukti bet kuri šalis. Savininkas arba administratorius apie tai praneša portale mygtuku **Pranešti apie nutraukimą**, rekomendavimo pradžios puslapyje arba agento puslapyje. Portalas pirmiausia parodo pabaigos datą ir gali paprašyti patvirtinti tapatybę. Pranešimas laišku ar el. paštu taip pat galioja, jį užregistruoja Rediacc darbuotojas. Iki pabaigos datos viskas vyksta kaip anksčiau. Įspėjimo terminas ir taisyklės laikotarpiui po pabaigos nurodyti sutartyje, kurią ir toliau galima gauti PDF formatu. Prekybos agentas, pranešęs apie nutraukimą, gali prarasti sutarties pabaigoje mokėtiną sumą, todėl pirmiausia verta perskaityti tą skyrių.

Pasibaigus sutarčiai, nuoroda ir kodas neįskaito naujų klientų, rekomendacijų sąrašas lieka matomas, o uždirbti atlygiai išlieka. Vėliau galima sugrįžti, o kartais pirmiausia sprendžia žmogus.

Paskyros negalima uždaryti, kol joje yra sutartis, jai skolingi pinigai arba ji dar gali uždirbti atlygį už rekomenduotą klientą. Pasibaigus rekomendavimo sutarčiai, savininkas gali laukti šių atlygių arba jų atsisakyti ir iš karto uždaryti paskyrą. Atsisakymo atšaukti negalima. Prekybos agento komisinių atsisakyti negalima, todėl tokia paskyra lieka atvira, kol nebegali atsirasti naujų komisinių.

## Lyderių lentelė ir pasitraukimas iš jos

Puslapyje **/account/partner-program/leaderboard** rodoma asmeninė pažanga ir ženkleliai. Kai dalyvauja pakankamai partnerių, pridedamas palyginimas, vėliau bendri etapai, o dar vėliau pirmasis partnerių dešimtukas, kiekvienas su klientų skaičiaus intervalu. Pavadinimas rodomas tik partneriui sutikus. Visi kiti rodomi kaip „Partneris“. Šis sąrašas pradedamas tik iš anksto įspėjus ir parodžius peržiūrą. Puslapyje niekada nerodomi pinigai ir kas yra klientai.

Klausimas dėl pavadinimo užduodamas pasirašant. Partneris pasirenka rodomą pavadinimą, ir jis gali skirtis nuo verslo pavadinimo. Atsakymą šiame puslapyje galima bet kada pakeisti vienu spustelėjimu, ir tai nieko nekeičia sutartyje ar atlygyje. Rediacc darbuotojas gali panaikinti pavadinimą, pavyzdžiui, kai jis priklauso kitam verslui. Tada puslapyje rodoma priežastis, o partneris gali pasirinkti kitą pavadinimą.

**Pasitraukti iš lentelės** pašalina partnerį iš to, ką mato kiti, iš karto ir bet kuriuo metu. Sutartis ir atlygiai nesikeičia, o **Sugrįžti** vėl įtraukia.

## Partnerių pokalbiai

Puslapyje **/account/partner-program/chat** DI atsako į klausimus apie produktą ir partnerių programą pagal viešą dokumentaciją ir pardavimo gaires, su nuorodomis į šaltinius. Jis gali klysti, todėl verta patikrinti susietus puslapius. Geriausia klausti angliškai. Klientų pavadinimų ir paslapčių pokalbyje nerašykite, o puslapyje nurodyta, kaip tekstas tvarkomas. Pokalbis skirtas aktyviems partneriams.

## Rekomenduokite ir uždirbkite

Puslapis **/account/refer** skirtas verslo klientams. Aktyvus partneris vietoj to dalijasi partnerio nuoroda. Tai aprašyta puslapyje [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing#refer-and-earn).

## Susiję puslapiai

- [Partnerių klientai, sandoriai ir pasiūlymai](/lt/docs/partner-portal-customers)
- [Partnerių administravimas](/lt/docs/admin-portal-partners)
- [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing)
