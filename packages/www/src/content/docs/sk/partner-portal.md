---
title: Partnerský portál
description: Stránky pre resellerov, odporúčací program, priestor pre obchodných zástupcov, zárobky a rebríček.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: sk
sourceHash: "4b54a5a125460a9c"
---

# Partnerský portál

Partnerský portál je časť webového portálu pre členov partnerského programu Rediacc na adrese **/account/partner**. Zahŕňa vstup do programu, získanie certifikátu, správu zákazníkov a skúšobných licencií, registráciu obchodných prípadov a zostavovanie ponúk. Kto patrí do programu a zároveň má bežný účet, vyberie si pri prihlásení jeden z nich a môže medzi nimi prepínať v bočnom paneli. Účet mimo programu uvidí oznámenie, že je potrebný partnerský prístup. Zákazníkov, obchodné prípady a ponuky opisuje stránka [Zákazníci, obchodné prípady a ponuky partnera](/sk/docs/partner-portal-customers).

Odporúčací program a rola obchodného zástupcu majú vlastné stránky pod **/account/partner-program**, opísané od časti [Vstup do odporúčacieho programu](#join-the-referral-program). Tieto stránky sa zobrazia, keď je program otvorený.

## Vstup do programu

1. Otvorte odkaz v e-maile s pozvánkou. Vedie na **/account/partner/invite/accept**.
2. Odkaz vás pripojí k partnerskej organizácii a pokračuje do portálu.

Odkaz bez tokenu, vypršaný alebo už použitý odkaz zobrazí vysvetlenie. Správca partnera môže poslať novú pozvánku. Táto pozvánka patrí k programu pre resellerov. Do odporúčacieho programu sa vstupuje priamo v portáli.

## Prehľad, tím a profil

| Stránka | Cesta | Použitie |
|---|---|---|
| Prehľad | `/account/partner` | Postup na úrovni s požiadavkami ďalšej úrovne, upozornenie, keď sa platnosť certifikátov skončí do 30 dní, nedávne obchodné prípady, úspechy a séria tréningov |
| Tím | `/account/partner/team` | Členovia a čakajúce pozvánky. Správcovia partnera môžu cez **Pozvať člena** pozvať na pracovný e-mail, člena **Odobrať** a pozvánku **Zrušiť**. Ostatní členovia vidia iba zoznam |
| Verejný profil | `/account/partner/profile` | Záznam vo verejnom adresári Nájsť partnera. Zverejnenie je dobrovoľné. Polia sú zobrazovaný názov, popis, URL loga, krajiny, jazyky a služby. Ukladá ich tlačidlo **Uložiť záznam** |
| Zmluva | `/account/partner/agreement` | Zmluva s resellerom v angličtine a nemčine na prečítanie, podpísanie a stiahnutie. Stránka sa zobrazí, keď ju Rediacc otvorí. Podpísať môže iba vlastník alebo správca organizácie a bez podpisu sa nič nezastaví |

Každý záznam schvaľuje správca a zmena ktoréhokoľvek verejného poľa ho pošle na schválenie znova. Upravovať môže iba správca partnera.

## Získanie certifikátu

1. Otvorte **/account/partner/study**. Tri smery (obchodný, technický a klastre) sú postupnosti modulov.
2. Otvorte modul. Jeho lekcia obsahuje interaktívne aktivity a tlačidlo **Označiť ako hotové** sa odomkne po vyskúšaní každej z nich.
3. Keď sú moduly smeru hotové, ďalším krokom je **Absolvovať skúšku**.
4. Otvorte **/account/partner/exam/:track** a vyberte **Začať skúšku**. Skúška má 20 otázok na 30 minút. Vyhodnotí ju tlačidlo **Odovzdať skúšku**.
5. Skóre 10 a viac znamená úspech a vydá sa štandardný certifikát. Za skóre 17 a viac sa vydá certifikát Pro. Po neúspechu výsledok odporučí moduly na zopakovanie.

Denný tréning na **/account/partner/drill** má päť otázok denne a je bez časomiery. Za nesprávnu odpoveď o nič neprídete, pri každej odpovedi je vysvetlenie a zhrnutie ukáže aktuálnu a najdlhšiu sériu.

## Certifikáty

Stránka **/account/partner/certificates** uvádza certifikáty s číslom, držiteľom, smerom, dátumami a stavom. **Stiahnuť PDF** certifikát uloží a **Kopírovať odkaz na overenie** dá odkaz, ktorý môže otvoriť ktokoľvek. Upozornenia v prehľade sa riadia dátumami predĺženia.

Verejná stránka **/account/verify** overí číslo certifikátu a **/account/verify/:certificateNumber** otvorí výsledok priamo. Prihlásenie netreba. Ukáže držiteľa, smer, program, stav a dátumy alebo uvedie, že číslo sa nenašlo.

## Podpora predaja

Rozcestník na **/account/partner/enablement** zhromažďuje argumenty a návody: čo je Rediacc, krátke predstavenie, hlavné funkcie, návod na prvé stretnutie, práca s námietkami, postavenie voči konkurencii, výber riešenia, produkt a služby a vysvetlenie cien. Každá téma sa otvára na **/account/partner/enablement/:slug**.

## Vstup do odporúčacieho programu

Keď je program otvorený, organizácia sa môže stať odporúčajúcim partnerom na **/account/partner-program/join**. Požiadať môže iba vlastník alebo správca organizácie. Stránka vedie piatimi krokmi:

1. **Krajina**: kde je firma registrovaná, z ktorej krajiny sa práca partnera prevažne vykonáva a aký je to typ podnikania, samostatne zárobkovo činná osoba alebo spoločnosť. Obe krajiny musia byť otvorené. Ak niektorá nie je, stránka to uvedie a nič sa neuloží. Niektoré krajiny žiadajú potvrdenie alebo registračné číslo. Stránka ukáže, čo tam platí, a odpovede sa stanú súčasťou zmluvy.
2. **Firma**: názov, webová stránka a IČ DPH alebo registračné číslo.
3. **Váš zárobok**: tabuľka odmien, bonus, limit a pravidlá na jednej stránke s platnými sumami.
4. **Pravidlá**: päť krátkych otázok, ktoré môžete skúšať toľkokrát, koľko treba.
5. **Zmluva**: meno, pracovná pozícia a potvrdenie, že smiete podpisovať. Portál môže najprv žiadať overenie totožnosti.

Zmluva má anglické a nemecké znenie a prepínač zobrazí jedno alebo druhé. Obe sa podpisujú spolu a obe sú v jednom PDF. Rozhoduje anglické znenie. Kde je nemecké znenie pre partnera výhodnejšie, môže sa oň partner oprieť. Pri podpise je jedna otázka, ktorá nie je súčasťou zmluvy: či [rebríček](#leaderboard-and-leaving-it) smie zobrazovať meno. Nič nie je vopred zvolené a podpísať sa dá s Áno aj s Nie.

Žiadosť môže čakať, napríklad na posúdenie človekom, na voľné partnerské miesto alebo na overenie DPH. Stránka uvedie dôvod a ďalší krok. Pri zamietnutej žiadosti je vidieť, čo napísal posudzovateľ a kedy je možné podať novú. Po podpise uvítacia stránka ukáže osobný odkaz a kód a ponúkne podpísanú zmluvu. Partner, ktorému sa zmluva skončila, môže z domovskej stránky vstúpiť znova. Kontroly prebehnú znova. Ak predchádzajúcu zmluvu ukončil Rediacc alebo jej históriu treba preveriť, najprv rozhodne človek.

## Domovská stránka odporúčajúceho partnera a odkaz

Stránka **/account/partner-program** je domovská stránka odporúčajúceho partnera. Ukazuje osobný odkaz a kód s tlačidlami na kopírovanie a pripravenú správu, ktorá otvorene hovorí, že odosielateľ dostáva odmenu. Partner to povie všade, kde odkaz alebo kód zdieľa, a neposiela nevyžiadané e-maily ani netelefonuje ľuďom, ktorí o to nežiadali. Túto stránku vidí iba vlastník alebo správca organizácie. Odmeny, výpovedná lehota a pravidlá vyplácania vychádzajú z verzie podpísanej zmluvy, takže nové sumy sa partnera týkajú až po novom podpise. O podpis požiada oznámenie na stránke. Podpísané kópie sa tu dajú stiahnuť.

Firma sa počíta, keď sa zaregistruje cez odkaz alebo zadá kód na svojej stránke predplatného. Kód sa prijíma v lehote, ktorú tam portál ukazuje, počítanej od prvej registrácie danej firmy, a iba pred jej prvou platbou. Firma sa počíta ako jeden zákazník, aj keď má viac účtov, napríklad s rovnakým vlastníkom, firemnou e-mailovou doménou alebo IČ DPH. Keď jednu firmu odporučia dvaja partneri, počíta sa skoršie odporúčanie. Zákazník vidí oznámenie, v ktorom je partner uvedený. Zoznam odporúčaní ukazuje stav a doterajšiu odmenu bez súkromných údajov zákazníka.

| Stav | Význam |
|---|---|
| Registrovaný | Zákazník má účet. Zatiaľ sa nič nezarobilo |
| Objednal | Existuje objednávka. Odmena sa riadi platbou |
| Platí po častiach | Zákazník platí po častiach a odmena rastie s každou platbou |
| Zaplatil | Zákazník zaplatil |
| Nezapočítané | Bez odmeny. V riadku je dôvod, napríklad že iný partner prišiel skôr |

Pozastavený alebo ukončený partnerský účet si zoznam ponechá a na stránke je uvedené, čo to znamená pre odkaz.

Niektoré odporúčania nemôžu priniesť odmenu, pretože partner má povinnosti aj voči zákazníkovi. Stránka preto pred prvou platbou položí niekoľko otázok, napríklad či partner rozhoduje o nákupe za zákazníka alebo mu za odplatu radí. Odpoveď áno nie je obvinením. Pozrie sa na ňu človek a porozpráva sa s partnerom. Keď sa niečo zmení, odpovede sa dajú zadať znova. Raz ročne sa stránka tiež opýta, či väčšina príjmov firmy pochádza od Rediacc. Kvôli tejto odpovedi sa žiadna odmena nestráca.

## Zárobky a vyúčtovania

Stránka **/account/partner-program/earnings** ukazuje, čo je zarobené, čo pôjde do ďalšieho vyúčtovania, čo sa prenáša a čo je vyplatené, spolu s dátumom ďalšieho vyúčtovania. Vyúčtovanie je jedno za každý mesiac a peniaze prídu najneskôr v posledný deň nasledujúceho mesiaca. Každé vyúčtovanie sa dá zobraziť alebo stiahnuť ako PDF a oprava je uvedená s dôvodom.

Odmeny sa počítajú v amerických dolároch a vyplácajú v eurách. Vyúčtovanie používa posledný kurz Európskej centrálnej banky pred dňom jeho vystavenia. Potom sa suma v eurách už nemení.

U odporúčajúceho partnera sa suma pod najmenšou výplatou uvedenou na stránke prenáša ďalej a neprepadá. Vypláca sa aspoň raz ročne s vyúčtovaním za december alebo s nasledujúcim vyúčtovaním, keď o to partner na stránke požiada. Obchodný zástupca najmenšiu sumu nemá.

Keď zákazník dostane peniaze späť, odmena odporúčajúceho partnera môže byť nižšia. Za jedného zákazníka nikdy nepresiahne pevný podiel z peňazí, ktoré Rediacc ponechá. Tento podiel uvádza zmluva a malé vrátenie platby často nič nezmení. Vyúčtovanie ukazuje, čo bolo prijaté, vrátené a ponechané a aká môže byť potom najvyššia odmena. Provízia obchodného zástupcu sa znižuje iba vtedy, keď dôvod vrátenia platby neležal na strane Rediacc.

Každé vyúčtovanie je zároveň faktúrou, ak si partner na stránke Zárobky nezvolí posielať vlastné faktúry. Od nasledujúceho vyúčtovania potom posiela faktúru ako PDF na contact@rediacc.com a jej číslo zadá na stránke vyúčtovania. Platba na toto číslo čaká.

**Niečo je zle** pri vyúčtovaní pošle krátku správu človeku, a to do dátumu, ktorý je tam uvedený, aj po platbe. Nezastaví to platbu sumy z vyúčtovania. Na odpoveď čaká iba tá časť, na ktorú sa pýtate.

**Namietať proti faktúre** je niečo iné a pri nesprávnej sume to netreba. Zákon umožňuje partnerovi namietať proti vyúčtovaniu ako faktúre. Doklad tým okamžite prestane byť faktúrou a na stránke sa to nedá vrátiť. Suma sa vyplatí tak či tak. Partner vystaví vlastnú faktúru a jej číslo zadá na stránke vyúčtovania.

## Daňové a platobné údaje

Karta na stránke Zárobky obsahuje právny názov, adresu a krajinu, IČ DPH alebo daňové číslo, informáciu, či sa účtuje DPH, majiteľa účtu, IBAN a voliteľne BIC. Na výplatu musia byť tieto údaje úplné. Uloženie si vyžiada overenie totožnosti. Potom sa z daňového čísla a IBAN zobrazujú iba posledné štyri znaky a pole, ktoré necháte prázdne, si ponechá uloženú hodnotu. Každá zmena bankového účtu alebo jeho majiteľa tiež pošle e-mail vlastníkom a správcom organizácie.

Bankový účet musí byť vedený na meno partnera alebo na názov jeho spoločnosti. Účet na iné meno najprv preverí človek v Rediacc a partner dostane e-mail. Peniaze zostávajú partnerovi. Prvá platba na nový účet čaká najmenej dva a najviac sedem dní a Rediacc partnerovi pred jej odoslaním zavolá. Chráni to peniaze partnera.

## Kalkulačka

Stránka **/account/partner-program/calculator** ukazuje, koľko objednávka vyplatí. Zadajte balík, počet licencií, mesačnú alebo ročnú fakturáciu a prípadne zľavu. Výsledok ukáže cenu za prvý rok, odmenu a najvyššiu sumu, ktorú objednávka môže vyplatiť. Odporúčajúci partner vidí aj stupne bonusu. Partner s oboma rolami si vyberie, ktorú zobraziť. Reselleri oceňujú vlastné ponuky v nástroji na zostavenie ponuky. Partner s podpísanou zmluvou vidí sumy z jej podpísanej verzie. Veľkú objednávku od odporučeného zákazníka predáva priamo Rediacc a vypláca sa za ňu najvyššia odmena, ak zákazníka skôr nezaregistroval reseller.

## Obchodní zástupcovia

Obchodní zástupcovia vstupujú na pozvanie. Stránka **/account/partner-program/agent** ukazuje aktuálny krok:

1. **Požiadať**: uveďte počet zamestnancov a kde sa dá overiť, cestu vstupu (odporúčajúci partner, ktorého zákazníci zaplatili, alebo zavedená spoločnosť), obe krajiny s odpoveďami na ich otázky, údaje o spoločnosti a referencie a odpovedzte na niekoľko otázok o skúsenostiach. Zástupcami sú spoločnosti s aspoň 3 zamestnancami. Menšia firma uvidí cestu do odporúčacieho programu a nič sa neuloží. Každú žiadosť číta človek.
2. Absolvujte [rozhovor](#agent-interview).
3. Prijmite pozvánku do uvedeného dátumu tak, že si prečítate a podpíšete zmluvu. Potom ju podpíše aj Rediacc a PDF sa dá stiahnuť. Obe jazykové znenia a otázka o mene fungujú ako v [odporúčacom programe](#join-the-referral-program).

Aktívny zástupca tu nájde kartu s osobným odkazom a kódom, zárobky, odkazy na vyúčtovania a kalkulačku, zákazníkov, materiály na prečítanie pred rozhovormi so zákazníkmi a zmluvu. Podpísané kópie sa dajú stiahnuť. Raz ročne krátke vyhlásenie potvrdí, že práca je stále nezávislá. Novú verziu zmluvy stránka ponúkne na prečítanie a podpis.

Niekedy zákazník príde vďaka práci zástupcu, ale bez odkazu alebo kódu, alebo sa na tom podieľali aj iní. Zástupca môže takého zákazníka nahlásiť na tej istej stránke, aj po skončení zmluvy. Stránka žiada meno, e-mailovú adresu účtu, deň prvého kontaktu a opis toho, čo zástupca urobil. Skôr než zástupca hlásenie odošle, povie o ňom kontaktnej osobe u zákazníka. Rozhoduje človek a uvedie dôvod. Ak zákazníka už má iný partner, zástupca môže dostať podiel.

## Rozhovor so zástupcom

Stránka **/account/partner-program/interview** je určená pozvanému uchádzačovi a vedie na ňu odkaz zo stránky zástupcu. Uvítacia stránka vysvetlí, čo sa bude diať, a pred prvou otázkou je text súhlasu. Odpovedať môžete ústne alebo písomne. Oba spôsoby používajú tie isté otázky a majú rovnakú váhu.

V rozhovore sa s uchádzačom zhovára AI, nie človek. Najprv prebehne skúška mikrofónu a rozhovor sa dá kedykoľvek zastaviť a pokračovať písomne. Rozpísaný text sa počas písania ukladá a odoslané odpovede sa nedajú meniť.

Odpovede číta a rozhoduje o nich človek. Neprideľuje sa žiadne skóre. Odpovede sa uchovávajú ako text do dátumu uvedeného na stránke a zvuk sa neuchováva. Na tej istej stránke ich môžete stiahnuť alebo odstrániť. Ak sa o žiadosti ešte nerozhodlo, vráti sa k človeku, ktorý môže uchádzača pozvať na nový rozhovor. Po ústnom rozhovore si uchádzač môže prečítať prepísaný text a uviesť, čo v ňom nesedí, a to až do rozhodnutia.

## Výpoveď

Podpísanú zmluvu môže ukončiť každá zo strán. Vlastník alebo správca podá výpoveď v portáli tlačidlom **Podať výpoveď** na domovskej stránke odporúčajúceho partnera alebo na stránke zástupcu. Portál najprv ukáže dátum skončenia a môže žiadať overenie totožnosti. Platí aj výpoveď listom alebo e-mailom a zaznamená ju človek v Rediacc. Do dátumu skončenia všetko pokračuje ako doteraz. Výpovedná lehota a pravidlá pre čas po skončení sú v zmluve, ktorá zostáva dostupná ako PDF. Obchodný zástupca, ktorý podá výpoveď, môže prísť o platbu pri skončení zmluvy, preto sa oplatí prečítať si najprv tento oddiel.

Po skončení odkaz a kód nepočítajú nových zákazníkov, zoznam odporúčaní zostáva viditeľný a zarobené odmeny zostávajú. Návrat je možný neskôr a niekedy o ňom najprv rozhodne človek.

Účet nemožno zrušiť, kým má zmluvu, kým mu niekto dlhuje peniaze alebo kým ešte môže získať odmenu za odporučeného zákazníka. Po skončení odporúčacej zmluvy môže vlastník na tieto odmeny počkať, alebo sa ich vzdať a účet zrušiť hneď. Vzdanie sa odmien sa nedá vrátiť. Provízie obchodného zástupcu sa vzdať nedá, preto jeho účet zostáva otvorený, kým už žiadna provízia nemôže prísť.

## Rebríček a odchod z neho

Stránka **/account/partner-program/leaderboard** ukazuje osobný pokrok a odznaky. Keď sa zapojí dosť partnerov, pribudne porovnanie, potom spoločné míľniky a neskôr prvých desať partnerov, každý s rozpätím počtu zákazníkov. Meno sa zobrazí iba vtedy, ak s tým partner súhlasil. Všetci ostatní sa zobrazujú ako „Partner“. Tento zoznam sa spustí až po oznámení vopred s náhľadom. Stránka nikdy neukazuje peniaze ani to, kto sú zákazníci.

Otázka o mene príde pri podpise. Partner si vyberie meno, ktoré sa má zobrazovať, a môže sa líšiť od názvu firmy. Odpoveď môže na tejto stránke kedykoľvek zmeniť jedným kliknutím a na zmluve ani na odmene sa tým nič nemení. Človek v Rediacc môže meno odobrať, napríklad keď patrí inej firme. Stránka potom ukáže dôvod a partner si môže vybrať iné meno.

**Odísť z rebríčka** odstráni partnera z toho, čo vidia ostatní, ihneď a kedykoľvek. Zmluva a odmeny zostávajú rovnaké a tlačidlo **Vrátiť sa** ho znova zapojí.

## Partnerský chat

Na stránke **/account/partner-program/chat** odpovedá AI na otázky o produkte a partnerskom programe z verejnej dokumentácie a predajných návodov s odkazmi na zdroje. Môže sa mýliť, preto sa oplatí odkazované stránky skontrolovať. Otázky fungujú najlepšie v angličtine. Mená zákazníkov a tajomstvá do chatu nepatria a stránka uvádza, ako sa s textom zaobchádza. Chat je pre aktívnych partnerov.

## Odporúčajte a zarábajte

Stránka **/account/refer** je pre firemných zákazníkov. Aktívny partner namiesto toho zdieľa partnerský odkaz. Opisuje ju stránka [Predplatné a licencovanie](/sk/docs/subscription-licensing#refer-and-earn).

## Súvisiace

- [Zákazníci, obchodné prípady a ponuky partnera](/sk/docs/partner-portal-customers)
- [Správa partnerov](/sk/docs/admin-portal-partners)
- [Predplatné a licencovanie](/sk/docs/subscription-licensing)
