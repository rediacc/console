---
title: Partnerportál
description: A viszonteladó partnerek oldalai, az ajánlóprogram, az értékesítési ügynöki terület, a bevételek és a ranglista.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: hu
sourceHash: "4b54a5a125460a9c"
---

# Partnerportál

A partnerportál a webportálnak a Rediacc partnerprogram tagjainak szóló része, a **/account/partner** alatt. Itt lehet csatlakozni a programhoz, minősítést szerezni, ügyfeleket és tesztlicenceket kezelni, valamint ügyleteket regisztrálni és ajánlatokat összeállítani. Aki a programnak és egy szokásos fióknak is tagja, bejelentkezéskor választ egyet, és az oldalsávból válthat. A programon kívüli fiók értesítést lát arról, hogy partneri hozzáférés szükséges. Az ügyfeleket, ügyleteket és ajánlatokat a [Partner: ügyfelek, ügyletek és ajánlatok](/hu/docs/partner-portal-customers) oldal írja le.

Az ajánlóprogramnak és az értékesítési ügynöki szerepkörnek saját oldalai vannak a **/account/partner-program** alatt, ezek leírása a [Csatlakozás az ajánlóprogramhoz](#join-the-referral-program) résztől kezdődik. Ezek az oldalak akkor jelennek meg, amikor a program nyitva van.

## Csatlakozás a programhoz

1. Nyissa meg a meghívó e-mailben lévő linket. Ez a **/account/partner/invite/accept** oldalra vezet.
2. A link csatlakoztatja Önt a partnerszervezethez, majd továbbirányítja a portálra.

Ha a linkből hiányzik a token, vagy a link lejárt vagy már felhasználták, az oldal elmagyarázza, mi a gond. Egy partneradminisztrátor új meghívót küldhet. Ez a meghívó a viszonteladói programhoz tartozik. Az ajánlóprogramhoz a portálon belül lehet csatlakozni.

## Irányítópult, csapat és profil

| Oldal | Útvonal | Mire való |
|---|---|---|
| Irányítópult | `/account/partner` | Előrehaladás a szintek között a következő szint követelményeivel, figyelmeztetés, ha egy tanúsítvány 30 napon belül lejár, legutóbbi ügyletek, eredmények és a gyakorlási sorozat |
| Csapat | `/account/partner/team` | Tagok és függőben lévő meghívók. A partneradminisztrátorok a **Tag meghívása** gombbal munkahelyi e-mail-címre küldhetnek meghívót, az **Eltávolítás** gombbal tagot távolíthatnak el, a **Visszavonás** gombbal pedig meghívót vonhatnak vissza. A többi tag csak a listát látja |
| Nyilvános profil | `/account/partner/profile` | A nyilvános „Partner keresése” jegyzékben megjelenő bejegyzés. A megjelenés önkéntes. A mezők: megjelenített név, leírás, logó URL-címe, országok, nyelvek és szolgáltatások. Ezeket a **Bejegyzés mentése** gomb menti |
| Megállapodás | `/account/partner/agreement` | A viszonteladói megállapodás angol és német nyelven, elolvasásra, aláírásra és letöltésre. Az oldal akkor jelenik meg, amikor a Rediacc megnyitotta. Csak a szervezet tulajdonosa vagy egy adminisztrátora írhatja alá, és aláírás nélkül semmi nem áll le |

Minden bejegyzést egy adminisztrátor hagy jóvá, és bármely nyilvános mező módosítása újra jóváhagyásra küldi. Csak partneradminisztrátor szerkeszthet.

## Minősítés megszerzése

1. Nyissa meg a **/account/partner/study** oldalt. A három képzési irány (értékesítési, műszaki és fürtözési) modulok sorozata.
2. Nyisson meg egy modult. A leckéje interaktív feladatokat tartalmaz, és a **Jelölés késznek** gomb akkor válik elérhetővé, amikor minden feladatot kipróbált.
3. Ha egy irány összes modulja kész, a **Vizsga letétele** a következő lépés.
4. Nyissa meg a **/account/partner/exam/:track** oldalt, és válassza a **Vizsga indítása** gombot. A vizsga 20 kérdésből áll, és 30 perc áll rendelkezésre. A **Vizsga beadása** gombbal kap értékelést.
5. 10 vagy több ponttal a vizsga sikeres, és normál tanúsítvány jár érte. 17 vagy több ponttal Pro tanúsítvány jár. Sikertelen vizsga után az eredményoldal átismétlendő modulokat ajánl.

A **/account/partner/drill** címen lévő napi gyakorlás naponta öt kérdés, időkorlát nélkül. A rossz válasz nem jár hátránnyal, minden válaszhoz magyarázat tartozik, az összesítés pedig az aktuális és a leghosszabb sorozatot mutatja.

## Tanúsítványok

A **/account/partner/certificates** oldal a tanúsítványokat sorolja fel számmal, birtokossal, képzési iránnyal, dátumokkal és állapottal. A **PDF letöltése** gombbal elmenthet egy tanúsítványt, az **Ellenőrző link másolása** pedig bárki által megnyitható linket ad. A megújítási dátumok alapján jelennek meg az irányítópult figyelmeztetései.

A **/account/verify** nyilvános oldal egy tanúsítványszámot ellenőriz, a **/account/verify/:certificateNumber** pedig közvetlenül az eredményt nyitja meg. Bejelentkezés nem szükséges. Az oldal mutatja a birtokost, a képzési irányt, a programot, az állapotot és a dátumokat, vagy jelzi, hogy a szám nem található.

## Értékesítési segédanyagok

A **/account/partner/enablement** címen lévő tartalomjegyzék érvpontokat és útmutatókat gyűjt össze: mi a Rediacc, rövid bemutatkozó, alapvető képességek, útmutató az első megbeszéléshez, az ellenvetések kezelése, versenypozicionálás, megoldásválasztó, termék és szolgáltatások szembeállítása, valamint az árazás magyarázata. Minden téma a **/account/partner/enablement/:slug** címen nyílik meg.

## Csatlakozás az ajánlóprogramhoz

Amikor a program nyitva van, egy szervezet a **/account/partner-program/join** oldalon válhat ajánlópartnerré. Csak a szervezet tulajdonosa vagy egy adminisztrátora jelentkezhet. Az oldal öt lépésen vezet végig:

1. **Ország**: hol van bejegyezve a vállalkozás, melyik országból végzik elsősorban a partneri munkát, és a vállalkozás fajtája, egyéni vállalkozó vagy cég. A programnak mindkét országban elérhetőnek kell lennie. Az oldal jelzi, ha valamelyikben nem az, és ekkor semmit nem tárol. Egyes országokban megerősítés vagy nyilvántartási szám szükséges. Az oldal megmutatja, mi érvényes ott, és a válaszok a megállapodás részévé válnak.
2. **Cég**: név, webhely, valamint közösségi adószám vagy cégjegyzékszám.
3. **Mennyit kereshet**: a díjtáblázat, a bónusz, a felső határ és a szabályok egy oldalon, az érvényben lévő összegekkel.
4. **Szabályok**: öt rövid kérdés, amelyekkel annyiszor próbálkozhat, ahányszor szükséges.
5. **Megállapodás**: név, beosztás és az aláírási jogosultság megerősítése. A portál előbb személyazonosság-ellenőrzést kérhet.

A megállapodásnak angol és német szövege van, egy kapcsoló mutatja az egyiket vagy a másikat. A kettőt egyszerre írják alá, és egyetlen PDF tartalmazza mindkettőt. Az angol szöveg az irányadó. Ahol a német szöveg kedvezőbb a partner számára, a partner arra hivatkozhat. Az aláírás mellett egyetlen kérdés szerepel, amely nem része a megállapodásnak: megjelenhet-e név a [ranglistán](#leaderboard-and-leaving-it). Semmi nincs előre kiválasztva, és Igen és Nem válasszal egyaránt alá lehet írni.

A jelentkezés várakozhat, például egy munkatárs elbírálására, szabad partnerhelyre vagy a közösségi adószám ellenőrzésére. Az oldal megnevezi az okot és a következő lépést. Az elutasított jelentkezésnél megjelenik, mit írt az elbíráló, és mikor lehet újra jelentkezni. Az aláírás után egy üdvözlő oldal mutatja a személyes linket és kódot, és felkínálja az aláírt megállapodást. Az a partner, akinek a megállapodása megszűnt, a kezdőoldalról újra csatlakozhat. Az ellenőrzések újra lefutnak, és ha a korábbi megállapodást a Rediacc szüntette meg, vagy az előzményeit meg kell vizsgálni, előbb egy munkatárs dönt.

## Ajánlói kezdőoldal és link

A **/account/partner-program** oldal az ajánlópartner kezdőoldala. Itt látható a személyes link és kód másológombokkal, valamint egy kész üzenet, amely nyíltan közli, hogy a feladó díjazást kap. A partner ezt mindenhol elmondja, ahol a linket vagy a kódot megosztja. Kéretlen e-maileket nem küld, és kéretlen hívásokat sem kezdeményez. Ezt az oldalt csak a szervezet tulajdonosa vagy egy adminisztrátora látja. A díjak, a felmondási idő és a kifizetési szabályok az aláírt megállapodás-verzióból származnak, ezért az új összegek egy partnerre csak új aláírás után érvényesek. Az aláírást egy sáv kéri, az aláírt példányok pedig itt tölthetők le.

Egy vállalkozás akkor számít, ha a linken keresztül regisztrál, vagy beírja a kódot az előfizetési oldalán. A kódot a portál az ott megjelölt időszakon belül fogadja el, a cég első regisztrációjától számítva, és csak az első fizetése előtt. Egy cég egy ügyfélnek számít akkor is, ha több fiókja van, például ugyanazzal a tulajdonossal, üzleti e-mail-domainnel vagy közösségi adószámmal. Ha két partner ajánl egy céget, a korábbi ajánlás számít. Az ügyfél értesítést lát, amely megnevezi a partnert. Az ajánlások listája az állapotot és az eddigi díjat mutatja, az ügyfél személyes adatai nélkül.

| Állapot | Jelentés |
|---|---|
| Regisztrált | Az ügyfélnek van fiókja. Még nem keletkezett díj |
| Megrendelte | Van megrendelés. A díj a fizetést követi |
| Fizet | Az ügyfél részletekben fizet, és a díj minden fizetéssel nő |
| Kifizetve | Az ügyfél fizetett |
| Nem számít | Nincs díj. A sor megadja az okot, például hogy egy másik partner volt az első |

A szüneteltetett vagy megszűnt partnerfiók megtartja a listáját, és az oldal jelzi, mit jelent ez a linkre nézve.

Egyes ajánlásokért nem járhat díj, mert a partnernek az ügyféllel szemben is van kötelezettsége. Az első fizetés előtt ezért az oldal feltesz néhány kérdést, például hogy a partner dönt-e a vásárlásról egy ügyfél helyett, vagy díjazásért ad-e neki tanácsot. Az igen válasz nem jelent vádat. Egy munkatárs megnézi, és beszél a partnerrel. Ha valami változik, a válaszok újra megadhatók. Évente egyszer az oldal azt is megkérdezi, hogy a vállalkozás bevételének nagy része a Rediacctól származik-e. E válasz miatt egyetlen díj sem vész el.

## Bevételek és elszámolások

A **/account/partner-program/earnings** oldal mutatja a megszerzett, a következő elszámolásban szereplő, az átvitt és a kifizetett összeget, valamint a következő elszámolás dátumát. Minden hónapra egy elszámolás készül, és a pénz legkésőbb a következő hónap utolsó napján megérkezik. Minden elszámolás megtekinthető vagy PDF-ben letölthető, a helyesbítés pedig az okával együtt szerepel a listában.

A díjakat amerikai dollárban számítjuk, és euróban fizetjük ki. Az elszámolás az Európai Központi Bank utolsó, az elszámolás napja előtti árfolyamát használja. Ezután az euróban kifejezett összeg nem változik.

Ajánlópartner esetén az oldalon megnevezett legkisebb kifizetésnél kisebb összeget átvisszük, tehát nem vész el. Évente legalább egyszer kifizetjük a decemberi elszámolással, vagy a következő elszámolással, ha a partner ezt az oldalon kéri. Az értékesítési ügynökökre nem vonatkozik legkisebb összeg.

Ha egy ügyfél pénzt kap vissza, az ajánlópartner díja alacsonyabb lehet. Egy ügyfélnél soha nem több, mint a Rediaccnál maradó pénz rögzített hányada. A megállapodás megnevezi ezt a hányadot, és egy kis visszatérítés gyakran semmit nem változtat. Az elszámolás mutatja, mennyi érkezett be, mennyit adtunk vissza és mennyi maradt, valamint hogy így legfeljebb mennyi lehet a díj. Az értékesítési ügynök jutaléka csak akkor alacsonyabb, ha a visszatérítés oka nem a Rediaccnál merült fel.

Minden elszámolás egyben a számla is, hacsak a partner a Bevételek oldalon nem választja, hogy saját számlát küld. A következő elszámolástól a partner PDF-ben küld számlát a contact@rediacc.com címre, és a számát beírja az elszámolás oldalán. A kifizetés erre a számra vár.

Az elszámoláson a **Valami hibás** gombbal rövid üzenetet küldhet egy munkatársnak az ott megjelölt dátumig, a kifizetés után is. Ez nem állítja le az elszámoláson szereplő összeg kifizetését. Csak a kifogásolt rész vár a válaszra.

A **Kifogás a számla ellen** más dolog, és egy hibás összeghez nincs rá szükség. A törvény lehetővé teszi, hogy a partner kifogást emeljen az elszámolás mint számla ellen. A dokumentum ekkor azonnal megszűnik számlának lenni, és ez az oldalon nem vonható vissza. Az összeget ettől még kifizetjük. A partner saját számlát állít ki, és a számát beírja az elszámolás oldalán.

## Adó- és kifizetési adatok

A Bevételek oldal egyik kártyája tartalmazza a jogi nevet, a címet és az országot, az adószámot (közösségi vagy belföldi), azt, hogy a partner felszámít-e áfát, a számlatulajdonost, az IBAN-t és egy nem kötelező BIC-kódot. A kifizetéshez ezeknek az adatoknak hiánytalannak kell lenniük. A mentés személyazonosság-ellenőrzést kér. Utána az adószámból és az IBAN-ból csak az utolsó négy karakter látható, az üresen hagyott mező pedig megtartja a tárolt értéket. A bankszámla vagy a tulajdonosa minden módosításáról e-mail megy a szervezet tulajdonosainak és adminisztrátorainak is.

A bankszámlának a partner saját nevén vagy a cége nevén kell lennie. A más néven lévő számlát előbb a Rediacc egy munkatársa vizsgálja meg, és a partner e-mailt kap. A pénz a partneré marad. Az új számlára az első kifizetés legalább kettő és legfeljebb hét napot vár, és a Rediacc felhívja a partnert, mielőtt elindul. Ez a partner pénzét védi.

## Kalkulátor

A **/account/partner-program/calculator** oldal mutatja, mennyi díj jár egy megrendelés után. Megadható a csomag, a licencek száma, a havi vagy éves díjfizetés és egy nem kötelező kedvezmény. Az eredmény az első év árát, a díjat és a megrendelés után legfeljebb járó összeget adja meg. Az ajánlópartner a bónuszlépcsőket is látja. A mindkét szerepkörrel rendelkező partner kiválasztja, melyiket mutassa az oldal. A viszonteladók az ajánlatkészítőben árazzák be saját ajánlataikat. Az a partner, aki már aláírt, az aláírt megállapodás-verzió összegeit látja. Egy ajánlott ügyfél nagy megrendelését a Rediacc közvetlenül értékesíti, és utána a legmagasabb díj jár, hacsak egy viszonteladó nem regisztrálta előbb az ügyfelet.

## Értékesítési ügynökök

Az értékesítési ügynökök meghívással csatlakoznak. A **/account/partner-program/agent** oldal mutatja az aktuális lépést:

1. **Jelentkezés** az alkalmazottak számával és azzal, hogy ez hol ellenőrizhető, a belépés módjával (olyan ajánlópartner, akinek az ügyfelei már fizettek, vagy bejáratott cég), a két országgal és a hozzájuk tartozó kérdésekkel, a cégadatokkal, néhány tapasztalatra vonatkozó kérdéssel és referenciákkal. Az ügynökök legalább 3 alkalmazottas cégek. A kisebb vállalkozás az ajánlóprogramhoz vezető utat látja, és semmi nem tárolódik. Minden jelentkezést egy munkatárs olvas el.
2. Az [interjú](#agent-interview) elvégzése.
3. A meghívó elfogadása a megjelölt dátum előtt, a szerződés elolvasásával és aláírásával. Ezután a Rediacc is aláírja, és a PDF letölthető. A két nyelv és a névre vonatkozó kérdés ugyanúgy működik, mint az [ajánlóprogramban](#join-the-referral-program).

Az aktív ügynök talál egy kártyát a személyes linkkel és kóddal, a bevételeket, az elszámolásokra és a kalkulátorra mutató linkeket, az ügyfeleket, az ügyfelekkel való beszélgetés előtt elolvasandó anyagokat és a szerződést. Az aláírt példányok letölthetők. Évente egyszer egy rövid nyilatkozat erősíti meg, hogy a munka továbbra is független. A szerződés új verziója elolvasásra és aláírásra jelenik meg.

Előfordul, hogy egy ügyfél egy ügynök munkájának köszönhetően érkezik, de a link vagy a kód nélkül, vagy mások is közreműködtek. Az ügynök ezt az ügyfelet ugyanazon az oldalon jelentheti be, a szerződés megszűnése után is. Az oldal a nevet, a fiók e-mail-címét, az első kapcsolatfelvétel napját és az ügynök tevékenységét kéri. A bejelentés elküldése előtt az ügynök szól erről az ügyfél kapcsolattartójának. Egy munkatárs dönt, és megindokolja a döntést. Ha az ügyfél egy másik partneré, az ügynök részesedést kaphat.

## Ügynöki interjú

A **/account/partner-program/interview** oldal a meghívott jelöltnek szól, és az ügynöki oldalról is elérhető. Egy üdvözlő oldal elmagyarázza, mi történik, és minden kérdés előtt megjelenik egy hozzájárulási szöveg. A válaszok szóban vagy írásban adhatók. Mindkét mód ugyanazokat a kérdéseket használja, és ugyanannyit ér.

A beszélgetésben egy AI beszél a jelölttel, nem egy ember. Előbb mikrofonpróba következik, a beszélgetés pedig bármikor leállítható és írásban folytatható. Az írásbeli vázlat gépelés közben mentődik, az elküldött válaszok pedig nem módosíthatók.

A válaszokat egy munkatárs olvassa el, és ő dönt. Nincs pontszám. A válaszokat szövegként őrizzük meg az oldalon megjelölt dátumig, a hangot nem. Ugyanazon az oldalon a válaszok letölthetők vagy törölhetők. Ha a jelentkezésről még nem született döntés, visszakerül egy munkatárshoz, aki új interjúra hívhatja meg a jelöltet. Beszélgetés után a jelölt a döntésig elolvashatja a leírt szöveget, és jelezheti, ha valami hibás benne.

## Felmondás

Az aláírt megállapodást bármelyik fél megszüntetheti. A szervezet tulajdonosa vagy egy adminisztrátora a portálon, a **Felmondás** gombbal mond fel az ajánlói kezdőoldalon vagy az ügynöki oldalon. A portál előbb megmutatja a megszűnés dátumát, és személyazonosság-ellenőrzést kérhet. A levélben vagy e-mailben történő felmondás is számít, ezt a Rediacc egy munkatársa rögzíti. A megszűnés dátumáig minden a megszokott módon folytatódik. A felmondási idő és a megszűnés utáni időszak szabályai a megállapodásban olvashatók, amely PDF-ben továbbra is elérhető. A felmondó értékesítési ügynök elveszíthet egy, a szerződés végén járó kifizetést, ezért ezt a szakaszt érdemes előbb elolvasni.

A megszűnés után a linken és a kódon keresztül érkező új ügyfelek már nem számítanak, az ajánlások listája látható marad, és a megszerzett díjak megmaradnak. A visszatérés később lehetséges, de néha előbb egy munkatárs dönt.

A fiók nem zárható be, amíg megállapodás tartozik hozzá, kifizetetlen összeg jár neki, vagy még díj járhat egy ajánlott ügyfél után. Az ajánlói megállapodás megszűnése után a tulajdonos megvárhatja ezeket a díjakat, vagy lemondhat róluk, és azonnal bezárhatja a fiókot. A lemondás nem vonható vissza. Az értékesítési ügynök jutalékáról nem lehet lemondani, ezért az a fiók nyitva marad, amíg már nem keletkezhet több jutalék.

## Ranglista és kilépés belőle

A **/account/partner-program/leaderboard** oldal a személyes előrehaladást és a jelvényeket mutatja. Ha elég partner vesz részt, összehasonlítás is megjelenik, majd közös mérföldkövek, később pedig az első tíz partner, mindegyiknél egy ügyfélszám-tartománnyal. Név csak akkor jelenik meg, ha a partner igent mondott. Az összes többi „Partner” néven szerepel. Ez a lista csak előzetes, előnézetet is tartalmazó értesítés után indul. Az oldal soha nem mutat pénzösszeget, és azt sem, kik az ügyfelek.

A névre vonatkozó kérdés aláíráskor jelenik meg. A partner választja meg a megjelenítendő nevet, amely eltérhet a vállalkozás nevétől. A válasz ezen az oldalon bármikor egy kattintással módosítható, és a megállapodáson és a díjazáson semmit nem változtat. A Rediacc egy munkatársa visszavehet egy nevet, például ha az egy másik vállalkozásé. Az oldal ekkor megmutatja az okot, és a partner másik nevet választhat.

A **Kilépés a ranglistáról** gomb azonnal és bármikor eltávolítja a partnert abból, amit mások látnak. A szerződés és a díjak változatlanok, a **Visszatérés** gombbal pedig újra csatlakozhat.

## Partneri csevegés

A **/account/partner-program/chat** oldalon egy AI válaszol a termékkel és a partnerprogrammal kapcsolatos kérdésekre a nyilvános dokumentáció és az értékesítési útmutatók alapján, a forrásaira mutató linkekkel. Tévedhet, ezért érdemes ellenőrizni a belinkelt oldalakat. A kérdések angolul működnek a legjobban. Ügyfélnevek és titkok nem valók a csevegésbe, az oldal pedig leírja, hogyan kezeljük a szöveget. A csevegés az aktív partnereknek szól.

## Ajánlás jutalomért

A **/account/refer** oldal az üzleti ügyfeleknek szól. Az aktív partner ehelyett a partnerlinkjét osztja meg. Leírása az [Előfizetés és licencelés](/hu/docs/subscription-licensing#refer-and-earn) oldalon található.

## Kapcsolódó oldalak

- [Partner: ügyfelek, ügyletek és ajánlatok](/hu/docs/partner-portal-customers)
- [Partneradminisztráció](/hu/docs/admin-portal-partners)
- [Előfizetés és licencelés](/hu/docs/subscription-licensing)
