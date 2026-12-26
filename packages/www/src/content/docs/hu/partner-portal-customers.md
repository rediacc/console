---
title: "Partner: ügyfelek, ügyletek és ajánlatok"
description: "Hogyan kezelik a partnerek az ügyfeleket és a tesztlicenceket, hogyan regisztrálnak ügyleteket és készítenek ajánlatokat."
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: hu
sourceHash: "8923f161751aa8d1"
---

# Partner: ügyfelek, ügyletek és ajánlatok

A **/account/partner** alatti oldalak a partner kereskedelmi munkáját szolgálják: ügyfelek, tesztlicencek, regisztrált ügyletek és ajánlatok.

## Ügyfelek

A **/account/partner/customers** oldal felsorolja a partner által kezelt szervezeteket; a lista cég vagy kapcsolattartó szerint kereshető. Egy cím beírása nem hoz létre fiókot, és nem küld e-mailt. Az ügyfél egy link elfogadásával kapcsolódik:

1. Válassza az **Ügyfél hozzáadása** lehetőséget, és adja meg a céget, egy kapcsolattartó nevét, és tetszés szerint a kapcsolattartó e-mail-címét. Az e-mail csak megjegyzés.
2. Másolja ki a portál által mutatott linket, és küldje el az ügyfélnek. A link egyszer használható, a megjelenített dátumig.
3. Az ügyfél megnyitja a linket, bejelentkezik a saját fiókjával, és elfogadja. Csak a szervezetének tulajdonosa fogadhatja el.

Az ügyfél ezután elfogadottként jelenik meg a várakozó helyett. Amíg egy ügyfél várakozik, az **Új link létrehozása** érvényteleníti a régebbi linkeket, és a kapcsolattartó e-mail-címe rögzíthető vagy javítható. Egy ügyfél csak egy partnerhez tartozik.

### Téves elfogadás visszavonása

Ha rossz fiók fogadta el, a partner adminisztrátora megnyitja az ügyfél oldalát, és a **Rossz fiók?** lehetőséget választja. Az ügyfél ismét várakozik, a régi linkek nem működnek tovább, és új link küldhető. A portál ezt elutasítja, amíg az ügyfélnek aktív tesztlicence (előbb vonja vissza), kiadott ajánlata (előbb archiválja) vagy futó fizetős licence (forduljon a támogatáshoz) van. A támogatás kezeli azt az ügyfelet is, akit az ügyféllinkek megjelenése előtt kapcsoltak össze.

## Tesztlicencek

A **/account/partner/customers/:id** címen lévő ügyféloldal a kapcsolattartási adatokat és a tesztlicenceket mutatja. Az alábbi műveletekhez elfogadott ügyfél kell.

- A **Bejelentkezési link küldése** bejelentkezési linket küld az ügyfélnek e-mailben.
- A **Tesztlicenc kiadása** annak az ügyfélnek szól, aki komolyan fontolgatja az Enterprise csomagot. A választott számú napig fut, egy felső határig. Ügyfelenként egy tesztlicenc adható; a tévedésből kiadott licenc 24 órán belül visszavonható és újra kiadható. A partnernél korlátozott, hogy hány futhat egyszerre.
- Minden licenc letölthető, e-mailben újraküldhető vagy visszavonható. A visszavonás megszünteti az ügyfél hozzáférését.

Az ügyfelek a tesztlicencüket a Tesztlicencek lapon látják, amelyet az [Előfizetés és licencelés](/hu/docs/subscription-licensing) oldal ír le.

## Ügyletek

Az ügylet regisztrálása a jóváhagyás után 90 napig védi a partner árrését egy lehetőségen. Ezalatt egy ügyfélhez csak egy jóváhagyott regisztráció tartozhat, az ügyfelet pedig a cég domainje azonosítja. Második regisztráció is beküldhető. A portál ekkor jelzi, hogy már van jóváhagyott, és a második nem hagyható jóvá, amíg az első érvényes.

1. Nyissa meg a **/account/partner/deals/new** oldalt.
2. Válasszon meglévő ügyfelet, vagy adjon meg újat (cég és domain).
3. Adja meg az értéket és a pénznemet, egy elég távoli várható lezárási dátumot és egy leírást. Megújítás nem regisztrálható új ügyletként.
4. Küldje be jóváhagyásra.

A **/account/partner/deals** lista a számot, az ügyfelet, az értéket, az állapotot és a védelmi időszakot mutatja, állapot szerint szűrhetően. A **/account/partner/deals/:id** címen lévő ügyletoldal a leírást, az állapot idővonalát, a védelmi időszakot és a kapcsolt ajánlatokat mutatja. Amíg az ügylet jóváhagyott, és az időszakon belül van, a kapcsolt ajánlatokra a regisztrált ügyletre járó kedvezmény vonatkozik. A **Jelölés megnyertként** és a **Jelölés elveszettként** csak nyitott időszakban működik.

## Ajánlatok

A **/account/partner/offers** oldal az ügyfélajánlatokat sorolja fel árajánlatszámmal, állapottal és a legutóbbi frissítéssel. Az **Új ajánlat** nevet és ügyfelet kér. Egy sor megnyitható, másolható, kiadás után archiválható, piszkozatként pedig törölhető.

A **/account/partner/offers/:id** címen lévő szerkesztőnek ezek a szakaszai vannak: **Beállítás**, **Kapacitás** és **Lemondott funkciók**, szolgáltatásonként egy (képzés, támogatás, migráció, helyreállítás és biztonság), **Az árban foglalt szolgáltatások** és **Kedvezmény**. Az `/account/partner/offers/:id/:section` egy szakaszt nyit meg. A módosítások automatikusan mentődnek, a regisztrált ügyletet a **Kedvezmény** szakaszban kapcsolhatja hozzá. Az **Árajánlat kiadása** rögzíti az ajánlat aktuális állapotát, árajánlatszámot ad, és az ajánlatot csak olvashatóvá teszi.

A **/account/partner/offers/:id/proposal** címen lévő javaslat az ügyfélnek szóló nézet. A **PDF letöltése** elkészíti az elküldhető dokumentumot.

## Az árban foglalt szolgáltatások

A nagy ügylet további szolgáltatásokat ad díjmentesen: biztonsági csomagot, több helyet a nyilvános csoportos képzésen, a legnagyobb ügyleteknél pedig 24/7 támogatást. A szerkesztő **Az árban foglalt szolgáltatások** szakasza megmutatja, melyek járnak az ügylethez, és mi hiányzik a következőhöz. A Rediacc csapatának szolgáltatásai az aláírt szerződésben megjelölt napon kezdődnek.

- Maguktól járnak. A javaslat mindegyiket megnevezi a listaértékével, és leírja, ki nyújtja.
- A küszöb az ügylet teljes időtartamra számított listaértékét veszi alapul. A partner saját kedvezménye ezen nem változtat.
- A Rediacc fizeti és teljesíti őket. A partner nem fizet értük, és nem is keres rajtuk.
- Ha egy nagyobb csomag olyat tartalmaz, amely már benne van az árban, a nagyobb csomag csak a különbözetbe kerül. A partner ezt a különbözetet a szokásos beszerzési árán veszi meg.

Az érvényes tanúsítvánnyal rendelkező partner a Rediacc nevében, rögzített díjért biztonsági csomagot vagy képzési helyeket teljesíthet:

1. Adja ki az árajánlatot, nyissa meg **Az árban foglalt szolgáltatások** szakaszt, és válassza a **Kérem, hogy teljesíthessem** lehetőséget. Minden megrendelésnél mindkét félnek egyet kell értenie. A Rediacc is megkérhet egy partnert. Ez a kérés az **Ajánlatok** oldalon jelenik meg.
2. Miután mindkét fél egyetértett, a javaslat a partnert nevezi meg a Rediacc nevében eljáróként. A partner a megrendeléstől számított 90 napon belül teljesít.
3. Miután az ügyfél visszaigazolta a teljesítést, a partner elküldi a számláját, és beírja a számát az **Ajánlatok** oldalon. A Rediacc 30 napon belül fizet.

## Kapcsolódó oldalak

- [Partnerportál](/hu/docs/partner-portal)
- [Partneradminisztráció](/hu/docs/admin-portal-partners)
