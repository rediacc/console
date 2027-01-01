---
title: "Előfizetés és licencelés"
description: "Hogyan illeszkednek egymáshoz a csomagok, a gépek és az adattárlicencek, és hogyan ellenőrizheti és frissítheti a licenceket a parancssorból."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: hu
sourceHash: "bbce4734116655b2"
---

# Előfizetés és licencelés

A licencelés dönti el, hány gépre terjed ki egy előfizetés, és hogy egy adattár létrehozható, átméretezhető vagy menthető-e. Három rész működik együtt. A fiókkiszolgáló aláírja a licenceket, és követi a használatot. A munkaállomáson futó `rdc` licenceket kér, és SSH-n keresztül telepíti őket a gépekre. Az egyes gépeken futó Rediacc-ügynök helyben ellenőrzi a telepített licencet, a fiókkiszolgáló hívása nélkül.

## Kétféle korlát

- A **licencek** gépekre szólnak: egy licenc egyidejűleg legfeljebb 5 gépre. Egy új gép az első 7 napban díjmentes. Lásd: [Gépek és fürtök](/hu/docs/subscription-licensing-slots).
- Az **adattárlicencek** aláírt fájlok, amelyek egy adattárat egy gépen engedélyeznek. Tartalmazzák a csomag korlátait és a lejáratot. Lásd: [Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations).

A csomagkorlátok a közös kódkönyvtár egyetlen táblázatából származnak, és egy teszt biztosítja, hogy az [árak oldal](/hu/pricing) licenc- és csapatcellái ugyanezzel a táblázattal egyezzenek. Az Enterprise csomagot az ügyfél országában működő minősített partner vagy közvetlenül a Rediacc értékesíti.

| Csomag | Licencek | Gépek | Adattár mérete (GB) | Létrehozások havonta | Felhasználók | Adattárak | CPU gépenként |
|---|---|---|---|---|---|---|---|
| Free licenc | 1 | Bármennyi | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1–{{limit:PROFESSIONAL.floatingMax}} | licencenként 5 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} licencenként | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1–{{limit:BUSINESS.floatingMax}} | licencenként 5 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} licencenként | Nincs korlát | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} vagy több | licencenként 5 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} licencenként | Nincs korlát | Nincs korlát | Nincs korlát |

Az Enterprise csomagnál az adattár mérete és a havi létrehozások száma alapérték, amelyet egy Enterprise-árajánlat megemelhet.

## Hogyan kap licencet egy adattárparancs

1. Jelentkezzen be az `rdc auth login` paranccsal.
2. Futtasson egy adattárparancsot, például `rdc repo create` vagy `rdc repo up`.
3. Ha a szükséges licenc hiányzik vagy lejárt, az `rdc` újat kér a fiókkiszolgálótól.
4. Az `rdc` a gépre írja az aláírt licencet, a gép pedig helyben ellenőrzi, mielőtt a művelet folytatódik.

Az első licencköteles művelet, amely nem talál licencet, interaktív terminálban engedélyezési folyamatot indít: a CLI kiír egy URL-t, megpróbálja megnyitni a böngészőt, és a jóváhagyás után egyszer újrapróbálja. A nem interaktív környezetek soha nem várnak böngészőre. Ezekhez hatókörrel korlátozott token kell:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

A `REDIACC_TOKEN` és a `REDIACC_ACCOUNT_SERVER` környezeti változó beállítása is működik. A token hatókörét az automatizáláshoz szükséges műveletekre korlátozza. A munkaállomás és a kiszolgáló közötti feladatmegosztásról lásd: [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent).

<a id="license-check"></a>

## Mit küld a licencellenőrzés

Az `rdc` akkor kér licencet a fiókkiszolgálótól, amikor egy alkalmazást létrehoznak, másolnak, átköltöztetnek vagy visszaállítanak. A gép magától megújítja, körülbelül 30 naponta, másolat esetén körülbelül 4 naponta. A fiók nélküli licenc 48 óránként újul meg. A futó alkalmazásoknak soha nincs szükségük erre a kapcsolatra.

| Elküldött adat | Cél | Megőrzés |
|---|---|---|
| Gépkód: a hardverazonosító, a rendszerazonosító és a hálózati kártyák címeinek hashe | A licenc géphez kötése és a gépek számolása | Az utolsó használat után 13 hónapig |
| A CPU-k száma | A csomagban engedett gépméret ellenőrzése | 400 nap |
| Az alkalmazás és az eredetije azonosítója, hogy eredeti vagy másolat-e, és a kért méret | A megfelelő licenc kiadása | A licencelőzményben az alkalmazás utolsó licence után 13 hónapig, vagy ameddig az előzmény, ha az alkalmazáshoz nincs szervezet rögzítve. A többi 400 nap |
| Az alkalmazás azonosítója, a hozzá tartozó szervezettel együtt tárolva | Az ügyfél saját adatainak bármikori visszaállítása és a visszaélések elleni védelem | Amíg a fiók létezik, utána az azonosító ellenőrzőösszege a fiók nélkül 24 hónapig. Free licenc esetén az azonosítónak nincs végdátuma: alkalmazásonként egy ilyen licenc adható |
| A tárhely azonosítója | A licenc hozzákötése | 400 nap |
| Az olyan alkalmazásoknál, amelyek nem egyetlen titkosított lemezből állnak, például Kubernetes esetén: a tárhely típusa, mérete, módosítási ideje és hozzáférési jogai. Egyébként a titkosított lemez azonosítója | A máshol is használt licenc felismerése | Nem őrizzük meg |
| A bejelentkezett fiók | Tudni, ki kérte | 400 nap |
| Hogy új műveletről vagy visszaállításról van-e szó, és melyik alkalmazásé | A visszaállításnak soha nem kell várnia | Nem őrizzük meg |
| Hogy az `rdc` AI-ügynök számára fut-e | A gépet az ügynök gépeként rögzítjük | Ameddig a gépet |
| Megújításkor a jelenlegi licenc vagy annak dátumai | A megújítás igazolása és a még nem esedékesek kihagyása | Nem őrizzük meg |
| Az `rdc` verziója | A túl régi verziók elutasítása | Nem őrizzük meg. Free licencnél 3 évig, az elfogadással együtt |
| Csak Free licencnél: a Feltételek elfogadása és a lezárt országokra vonatkozó nyilatkozat | Bizonyíték | Az elfogadás 3 évig, a nyilatkozat a megtétele évének végétől számított 5 évig |

Az IP-címet nem tároljuk a licenc mellett. Free licencnél a kulcsolt hashét 72 órán át megőrizzük. A cím országa dönti el, hogy ott kiadható-e új licenc. Ezt az országot addig őrizzük meg, ameddig a nyilatkozatot. Lásd: [Lezárt országok](/hu/docs/installation#closed-countries).

A licenckérés nem tartalmazza a gépek és alkalmazások nevét, sem a fájlok tartalmát. Ettől külön az `rdc` a szervezet [tevékenységnaplójába](/hu/docs/account-security-activity) írja a gép és az alkalmazás nevét, a parancsot, annak eredményét és egy hibaszöveget, amelyeket három hónapig őrzünk meg. [Saját fiókkiszolgáló](/hu/docs/on-premise) esetén a gépek csak azzal a kiszolgálóval kommunikálnak.

## Hogyan indulnak, újulnak meg és érnek véget a fizetős csomagok

A fizetős csomagok azonnal elindulnak, és számlát állítunk ki róluk. A fizetési határidő 14 nap, és az a fiók, amelynek a számlája ezután még körülbelül 7 nappal is kifizetetlen, visszakerül a már kifizetett csomagra, ennek híján pedig egy ingyenes csomagra. Az olyan vállalkozás első licence, amely a fiókportálon egy évre rendel, és még soha nem fizetett ki nekünk számlát, korábbi lejárati dátummal indul, amelyet a megrendelési oldal megnevez. A befizetéssel a teljes időtartamot kapja meg, az első naptól számítva. A fizetős csomagoknak nincs próbaidőszaka. A minősített Rediacc-partner tesztlicencet adhat ki annak az ügyfélnek, aki komolyan fontolgatja az Enterprise csomagot: legfeljebb 30 napra, legfeljebb 10 gépre, ügyfelenként egyszer.

A havi csomag számlával újul meg. A következő hónap számlája 14 nappal a kifizetett hónap vége előtt érkezik, és annak utolsó napján esedékes. A tulajdonosok és az adminisztrátorok e-mailben kapnak emlékeztetőt. A fizetési határidőtől kezdve a portál is megmutatja nekik, mennyi a még rendezetlen összeg, a banki adatokat, valamint azt a napot, amikor a csomag megváltozna.

A vállalkozások éves csomagja is számlával újul meg. Egy 60 nappal korábban küldött e-mail megnevezi a következő év árát. A számla 30 nappal a kifizetett év vége előtt érkezik, és annak utolsó napján esedékes. A magánszemély éves csomagja az egyéves időszak végén megszűnik: körülbelül egy hónappal előtte e-mail érkezik, és ugyanaz a csomag attól kezdve a kifizetett napok elvesztése nélkül újra megrendelhető.

Ha az Általános Szerződési Feltételek megváltoznak, a fizetős csomag a kifizetett időszak végéig az elfogadott változat szerint fut tovább. A következő időszakról akkor állítunk ki számlát, amikor egy tulajdonos vagy adminisztrátor elfogadta az új változatot.

A Free csomag (díjmentes regisztrált fiók) az, ahonnan minden új fiók indul, és ez az állandó alapszint. A fiók ide tér vissza, amikor egy fizetős előfizetés felmondás vagy kifizetetlen számla miatt véget ér. Az előfizetés vége után a futó adattárak tovább működnek. Arról, hogy mi és mikor áll le, lásd: [Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations).

Az Edge és a Stable csatornán ugyanaz a fiók, ugyanazok a csomagok és korlátok érvényesek. Lásd: [Kiadási csatornák](/hu/docs/release-channels).

## Megrendelések, árak és áfa

A megrendelési oldal megkérdezi, ki rendel: vállalkozás, közintézmény vagy más szervezet, illetve magánszemély. A megrendelés gombja fölött megjeleníti a csomagot, a licencek számát, a számlázási időszakot, az árat, az áfát, valamint azt, hogy a csomag mikor újul meg vagy ér véget. A számlázási ország dönti el a pénznemet: euró az Európai Unióban, Izlandon, Liechtensteinben, Norvégiában, Svájcban, az Egyesült Királyságban, Andorrában, Monacóban, San Marinóban és a Vatikánban, mindenhol máshol amerikai dollár. Ahol egy országnak egynél több pénzneme van, a megrendelési oldal és a **Hely és nyelv** menü felkínálja a választást. Az ár ekkor az adott pénznem árlistájából, az áfa pedig a számlázási országból adódik. A kifizetett időszak megtartja a pénznemét. A számlákat banki átutalással kell fizetni.

| Ki rendel | Megjelenített ár | Áfa a számlán |
|---|---|---|
| Vállalkozás másik EU-országban, megerősített közösségi adószámmal | Áfa nélkül | Nincs, a vállalkozás maga vallja be (fordított adózás) |
| Vállalkozás az EU-n kívül | Áfa nélkül | Nincs, kivéve, ha az ország vagy állam joga ott adót ír elő; ezt megrendelés előtt megmutatjuk |
| Bármely más vállalkozás | Áfa nélkül | Hozzáadódik, és megrendelés előtt megmutatjuk |
| Magánszemély az EU-ban | Végösszeg áfával | Benne van, és a számlán szerepel |
| Magánszemély az EU-n kívül | Végösszeg | Az adott ország adója, ha jár ilyen, és a számlán szerepel |

Magánszemély ügyfelek a Professional és a Business csomagot rendelhetik meg, havi vagy éves díjfizetéssel. A [Hol érhető el a Rediacc](/hu/availability) oldal országonként megmutatja, mit rendelhetnek a cégek és a magánszemélyek, és miért nem lehetséges még valami. Az Enterprise csomag, az árajánlatok, az AI-kreditek, a karbantartási szabályzatok és a fizetős szolgáltatások csak vállalkozásoknak és más szervezeteknek szólnak. Az [árak oldal](/hu/pricing) a **Magánszemély (áfával)** alatt minden EU-országra mutatja a végösszeget. Az azon az oldalon szereplő, vállalkozásoknak szóló árak áfa nélkül értendők.

Több licenc, illetve a váltás a Professional csomagról a Business csomagra azonnal érvénybe lép. Csak a kifizetett időszakból hátralévő napokra eső különbözetről állítunk ki számlát, és az időszak vége nem változik. Ha ez a számla kifizetetlen marad, csak a módosítás vonódik vissza, a fizetős csomag pedig folytatódik. A havi díjfizetésről évesre váltás új időszakot indít, és a kifizetett hónap fel nem használt napjai levonódnak az új számlából. Kevesebb licenc a következő időszaktól lehetséges, a támogatáson keresztül.

## Felmondás és elállás

A fizetős csomag bármikor felmondható. A már kifizetett időszak végéig fut, és több számlát nem állítunk ki. Háromféleképpen teheti meg:

1. A tulajdonos a portál előfizetési oldalán (**/account/subscription**) mondja fel. A felmondás az utolsó napig ugyanott visszavonható.
2. A [Szerződés felmondása itt](/hu/cancel-contract) oldal bejelentkezés nélkül működik. A webhely minden oldalának alján van rá link.
3. E-mailben a [contact@rediacc.com](mailto:contact@rediacc.com) címre.

A portál és az oldal azonnal e-mailben, dátummal és időponttal igazolja vissza a beérkezést. Az oldalon tett nyilatkozat után a fiók tulajdonosa egy e-mailt is kap egy gombbal, amely végrehajtja a felmondást. A gomb használata nélkül egy munkatárs hajtja végre, és a nyilatkozat a beérkezés időpontjától számít.

A magánszemély 14 napon belül indoklás nélkül el is állhat a megrendeléstől, a portálon vagy az [Elállás a szerződéstől](/hu/withdraw-contract) oldalon. A befizetett pénzt 14 napon belül banki átutalással visszakapja. A használat napjaiért csak akkor számítunk fel díjat, ha az ügyfél a megrendeléskor kérte, hogy a szolgáltatás még e 14 nap vége előtt induljon el. A fiók ezután azzal a csomaggal rendelkezik, amely a megrendelés előtt volt. Elállás után ugyanannak a személynek a következő csomagja akkor indul el, amikor a fizetése beérkezett.

## Licencek ellenőrzése és frissítése

Az előfizetés állapotának, illetve egy gép állapotának megjelenítése:

```bash
rdc plan status
rdc plan status -m <machine>
```

Egy adattár licencének frissítése egy gépen:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

A `--repo` hivatkozásnak feloldhatónak kell lennie a helyi `rdc` konfigurációban. A gépen megtalált, de a konfigurációból hiányzó adattárat a parancs hibaként jelenti. A telepített licenc részleteihez, a megújítási állapotot is beleértve, futtassa az `rdc machine status <machine> --licenses` parancsot.

## Tesztlicencek

A fiókbeállítások Tesztlicencek lapja (**/account/eval-licenses**) a szervezetnek kiadott tesztlicenceket sorolja fel, amelyeket általában egy próbaprojektet (proof of concept) végző Rediacc-partner ad ki. Minden sor mutatja a kiadást, a kiállítás dátumát, a lejáratot a hátralévő napokkal és az állapotot. A **Letöltés** gombbal az aktív tesztlicenc licencfájlja menthető, lejárat után a gomb nem használható. A lejárat végleges: utána a licenc nem használható. Az e-mail-figyelmeztetések a tesztlicenc lejáratára vonatkozó beállítást követik, lásd: [Portálértesítések és e-mail-értesítések](/hu/docs/portal-notifications).

## Ajánlás jutalomért

Amikor a program nyitva van, az üzleti ügyfelek a portálon a **/account/refer** oldalt találják. Itt személyes link és egy rövid, megosztható szöveg található. Az oldal megnevezi a jutalmat, amely egy számlából levont összeg vagy több adattár, és az ismerős is kaphat jutalmat. A program szabályai megmondják, mikor jár a jutalom, és van-e felső korlát. Nem jár jutalom az ügyfél saját fiókjaiért vagy cégéért, sem olyan ismerősért, akit egy Rediacc-partner ajánlott. Az új ismerőst előbb egy munkatárs ellenőrizheti.

A számlából levont összeg kétféleképpen működik. Az ismerősnek kedvezmény, és az áfa előtti árat csökkenti. A linket megosztó ügyfélnek jutalom: az áfát a teljes árra számítjuk, és a jutalom a végösszegből vonódik le. A számla a végösszeg alatt tünteti fel. A jutalom amerikai dollárban megadott összeg. Az euróban kiállított számla ugyanazt az értéket euróban mutatja, az eurós árlista árfolyamán. Ha a számla összege kisebb, a maradék elvész.

Az az ügyfél, aki egy partnertől hallott a Rediaccról, az előfizetési oldalon adhatja meg a partnerkódot. Az ott látható időszak a cég első regisztrációjától számít, nem fiókonként. Ez nem kedvezménykód.

## Kapcsolódó oldalak

- [Gépek és fürtök](/hu/docs/subscription-licensing-slots)
- [Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations)
- [Licencmegújítás a gépeken](/hu/docs/subscription-licensing-renewal)
- [Licenclánc és delegáció](/hu/docs/license-chain)
- [Helyszíni telepítés](/hu/docs/on-premise)
