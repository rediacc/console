---
title: AI vo webovom portáli
description: "AI chat v portáli: čo dokáže, kedy sa pred zmenou opýta a kedy nie, poskytovatelia AI, využívanie a kredity."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: sk
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Webový portál má tri stránky AI: chat s asistentom, zoznam poskytovateľov, z ktorého chat čerpá, a stránku, ktorá ukazuje využívanie modelov a zostatok kreditu Rediacc AI. Chat číta svoj profil AI zo šifrovanej konfigurácie, preto sa správy nedajú odosielať, kým je konfigurácia zamknutá ([Úložisko konfigurácií](/sk/docs/config-storage)).

**Mení chat niečo bez opýtania?** Niektoré veci áno. Pred niektorými krokmi sa pýta a iné zmeny robí bez otázky, napríklad zálohové snímky, forky a zmeny vo forku. Pravidlá nájdete v časti [Chat s asistentom](#assistant-chat).

## Chat s asistentom

Chat na adrese **/account/console/ai** je konverzácia s modelom, ktorý dokáže čítať a ovládať infraštruktúru organizácie pomocou tých istých príkazov ako [webová konzola](/sk/docs/web-console). Odpovedá na otázky, napríklad ktoré repozitáre bežia, kedy naposledy prebehla ktorá záloha alebo či niečo nie je v poriadku, a podľa odpovede koná.

1. Otvorte chat a napíšte otázku alebo pokyn. Tlačidlo Zastaviť ukončí odpoveď, ktorá sa ešte vypisuje. [Príkazy](#commands-in-the-text-box) sa píšu do toho istého poľa.
2. Ak nechcete zadávať názov zdroja, otvorte chat zo stránky stroja alebo repozitára. Ten sa pripojí ako kontext.
3. Voliteľne vyberte model a úsilie. Oboje má predvolené hodnoty z profilu poskytovateľa a platí od nasledujúcej správy.
4. Skontrolujte každý príkaz, ktorý chat pozdrží na schválenie. Chat zobrazí celý príkaz a schválenie ho spustí jeden raz. Niektoré schválenia vyžadujú potvrdenie prístupovým kľúčom. Rizikové povolenie sa nevzťahuje na príkazy, ktoré navrhne AI ([Schvaľovanie](/sk/docs/config-storage#approvals)).

AI sa môže mýliť. Pred niektorými krokmi sa pýta a iné kroky môžu prebehnúť bez otázky: číta logy a súbory, vytvára zálohové snímky a forky a robí vo forku zmeny, ktoré možno vrátiť späť. Príkaz shellu povolený vo forku tam môže odstrániť súbory. Skôr než začnete, majte otestovanú zálohu.

Pri upravenej správe zostáva zachovaná staršia verzia a šípkami verzií prechádzate medzi vetvami. Konverzácie sú zoradené podľa posledného použitia a dajú sa pripnúť, znova otvoriť a odstrániť. Na otvorenie uloženej konverzácie treba odomknutú konfiguráciu. Počítadlá tokenov pri odpovedi ukazujú vstupné a výstupné tokeny. Ak je poskytovateľom Rediacc AI, štítok s kreditom ukazuje zostatok.

## Príkazy v textovom poli

Textové pole chatu prijíma slová aj príkazy. Príkaz sa spustí priamo a žiadny model sa nepýta. Funguje to aj tam, kde nie je nastavený žiadny poskytovateľ AI.

1. Napíšte `rdc` a medzeru. Pole sa zmení na príkazový riadok s návrhmi. Alebo napíšte `/` a otvorí sa ponuka toho, čo chat dokáže, napríklad príkazy, recepty, spustenia, nový chat a pomocník. Keď budete písať ďalej, nájde sa aj zodpovedajúci príkaz.
2. Stlačením klávesu Enter riadok spustíte. Príkaz, ktorý potrebuje schválenie, sa najprv opýta, ako všade v konzole. Riadok, v ktorom niečo chýba, sa nespustí a **Vyplniť ako formulár** otvorí jeho formulár priamo na mieste.
3. Vložte viac riadkov, z ktorých sa každý začína na `rdc`, a získate jeden zoznam. Pred spustením prvého zobrazí každý krok a to, čo stojí v ceste, a prvý neúspešný zastaví ostatné.
4. V prázdnom poli stlačte šípku nahor a vráti sa posledný príkaz.

Známy príkaz bez `rdc` sa iba ponúkne ako príkaz. Enter ho pošle asistentovi ako slová. **Radšej sa opýtať asistenta** urobí to isté s riadkom, ktorý sa začína na `rdc`.

**Číta asistent tieto príkazy?** S nasledujúcou správou áno: príkaz a najviac 4 000 znakov jeho výstupu sa odošlú poskytovateľovi AI. Pri každom príkaze je to uvedené a jedným stlačením ho pred asistentom skryjete. **Skrývať moje príkazy pred asistentom** v ponuke nastavení chatu to urobí pre všetky príkazy jednej osoby. Vlastníci a správcovia to môžu urobiť pre všetkých členov na stránke poskytovateľov AI.

Príkazy spustené, keď nie je otvorená žiadna konverzácia, sú v časti **Moje príkazy**. Asistent ich nikdy nečíta.

**Čo práve beží?** Kým nejaký príkaz beží, skončil sa neúspechom, ktorý ešte nikto nevidel, alebo čaká na odpoveď, oznamuje to malá značka vedľa tlačidla na odoslanie. Stlačenie značky alebo `/runs` v prázdnom poli otvorí nad poľom krátky zoznam, z ktorého sa otvorí každé spustenie. Na ostatných stránkach je značka vedľa tlačidla asistenta. Všetky spustenia za posledných 30 dní sú v časti [Spustenia](/sk/docs/portal-runs).

## Nastavenia portálu v chate

Chat vie pomôcť aj so samotným portálom. Odpovedá tlačidlami a kartami, ktoré vykresľuje stránka, a pred kliknutím sa nič neotvorí ani nezmení.

1. **Nájdite nastavenie.** Opýtajte sa, kde sa nastavenie nachádza, napríklad „Kde pridám člena?“. Odpoveď má tlačidlo **Ukáž mi**, ktoré otvorí stránku a na chvíľu orámuje nastavenie. Ak nejaká rola stránku otvoriť nemôže, chat povie, kto môže.
2. **Získajte bezpečnostné tipy.** Opýtajte sa „Čo by zvýšilo našu bezpečnosť?“. Vlastníci a správcovia vidia najviac tri otvorené body [kontrolného zoznamu zabezpečenia](/sk/docs/organization-security), každý s tlačidlom na príslušnú stránku. Tento zoznam vytvára prehliadač a AI ho nevidí.
3. **Zmeňte osobné nastavenie.** Požiadajte o iný jazyk portálu, tmavý alebo svetlý vzhľad, alebo o zapnutie či vypnutie oznámení vo vyskakovacích oknách. Karta zobrazí starú a novú hodnotu. **Zmeniť** ju nastaví a **Vrátiť späť** obnoví starú.
4. **Sprísnite pravidlo.** Vlastníci a správcovia môžu vyžadovať dvojfaktorové overenie od všetkých alebo nastaviť kratší čas nečinnosti. Karta najprv povie, koho sa pravidlo týka, a každá zmena vyžaduje prístupový kľúč. Pravidlo sa dá zmierniť len na jeho vlastnej stránke.

Chat nemení členov, roly, balíky, platby, heslá ani trezor. Uvedie stránku, kde to urobí človek. Do chatu nepíšte heslá, kľúče ani kódy na obnovenie, pretože chat sa ukladá.

## Poskytovatelia AI

Zoznam na adrese **/account/console/ai-providers** určuje, ktoré modely môže asistent používať. Poskytovateľ je profil: predvoľba (napríklad Anthropic alebo vlastný koncový bod), základná URL, model, maximálna veľkosť výstupu a voliteľne predvolené úsilie. Kľúče sa zapisujú do šifrovanej konfigurácie a server účtov ich ukladá iba v šifrovanej podobe. Pre chat otvorí hosťovaná služba príkazov vo svojej operačnej pamäti iba kľúč práve používaného poskytovateľa ([čo otvára a na ako dlho](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Pri službe príkazov, ktorú prevádzkujete sami, ich Rediacc nedokáže otvoriť.

1. Vyberte **Pridať poskytovateľa**, vyplňte profil a uložte ho. Tlačidlo Upraviť mení existujúci profil a prázdne pole kľúča ponechá uložený kľúč.
2. Vyberte **Otestovať**. Skutočné volanie musí použiť testovací nástroj a odpovedať. Výsledok ukáže úspech alebo neúspech s dôvodom, stavový kód HTTP, odozvu a zistené funkcie (streamovanie, nástroje).
3. Vyberte **Nastaviť ako predvolený**, ak má asistent začínať s týmto profilom. Tlačidlo **Odobrať** ho vymaže z konfigurácie.

Poskytovatelia patria ku konfigurácii. Poskytovatelia organizácie platia pre každý tím, ktorý nemá vlastných, a poskytovatelia tímu majú v danom tíme prednosť. Vlastníci a správcovia spravujú poskytovateľov organizácie a správcovia tímu poskytovateľov svojho tímu. Blok s pravidlami modelov na tej istej stránke obmedzuje, ktoré modely môžu používať členovia.

S každou správou asistent posiela modelu jazyk portálu a rolu osoby, ktorá píše. Vlastník alebo správca môže zapnúť, aby sa posielali aj meno tejto osoby, názvy jej tímov a názov organizácie. Na začiatku je to vypnuté. Na zapnutie je potrebný prístupový kľúč. E-mailové adresy sa nepridávajú. Model môže tieto údaje zopakovať v odpovedi a odpovede sa ukladajú spolu s chatom.

## Rediacc AI

Rediacc AI je plánované pre balík Enterprise a zatiaľ nie je dostupné. S ním organizácia nepotrebuje vlastný kľúč poskytovateľa. Model vyberá Rediacc a požiadavky sa platia kreditmi. Bude sa ponúkať s balíkom Enterprise, v krajinách, ktoré povoľuje poskytovateľ modelu.

1. Keď bude dostupné, vlastník alebo správca otvorí **/account/ai-credits** a prijme text o Rediacc AI za organizáciu. Členovia si môžu text prečítať.
2. Súhlas možno odvolať na tej istej stránke alebo e-mailom na [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI sa potom pre organizáciu zastaví.

Na chat odpovedá Anthropic Ireland, Limited a odovzdáva ho ďalej Cloudflare, Inc. Sú ďalšími sprostredkovateľmi spoločnosti Rediacc a uvádza ich [Zmluva o spracúvaní osobných údajov](/sk/data-processing-agreement). Známe tajomstvá sa vopred maskujú; neznáme tajomstvá a osobné údaje nie. Tajomstvá s menej ako šiestimi znakmi sa nie vždy maskujú. Nepoužívajte Rediacc AI s osobitnými kategóriami osobných údajov (napríklad s údajmi týkajúcimi sa zdravia) ani s informáciami, na ktoré sa vzťahuje profesijné tajomstvo. [Zásady ochrany osobných údajov](/sk/privacy-policy) uvádzajú, ako dlho sa text a záznamy uchovávajú.

## Využívanie AI a kredity

Stránka na adrese **/account/ai-credits**, ktorá sa zobrazuje ako karta AI v nastaveniach účtu, ukazuje využívanie modelov a zostatok kreditu Rediacc AI.

1. Vyberte obdobie. Určuje časové okno pre všetky tabuľky.
2. Prezrite si využívanie podľa dňa, modelu a člena: volania, neúspešné volania a vstupné, výstupné a uložené (cached) tokeny. Vlastníci a správcovia vidia všetkých členov, členovia vidia iba seba.
3. Vyberte **Exportovať CSV** a stiahnite údaje za obdobie.

V balíkoch, ktoré obsahujú Rediacc AI, ukazujú balíky kreditov, koľko bolo pridelené, kedy ktorý balík vyprší a v akom je stave (aktívny, vypršaný alebo s vrátenou platbou). Nízky zostatok sa zvýrazní a kredity pridáva podpora. Ak je Rediacc AI pre organizáciu vypnutá alebo pre všetkých pozastavená, stránka to uvedie. Zobrazuje sa tu aj využívanie vlastných kľúčov poskytovateľov organizácie.

## Súvisiace

- [Agentic Operations](/sk/docs/agentic-operations)
- [Webová konzola](/sk/docs/web-console)
- [Úložisko konfigurácií](/sk/docs/config-storage)
