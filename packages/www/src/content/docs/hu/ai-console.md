---
title: AI a webportálon
description: "AI-csevegés a portálon: mire képes, mikor kérdez, mielőtt módosít valamit, és mikor nem, az AI-szolgáltatók, a használat és a kreditek."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: hu
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

A webportálon három AI-oldal található: az asszisztenscsevegés, a csevegés által használt szolgáltatók listája, valamint egy oldal, amely a modellhasználatot és a Rediacc AI kreditegyenlegét mutatja. A csevegés a titkosított konfigurációból olvassa be az AI-profilját, ezért zárolt konfiguráció esetén a küldés le van tiltva ([Konfigurációtár](/hu/docs/config-storage)).

**Módosít a csevegés bármit kérdés nélkül?** Néhány dolgot igen. Egyes lépések előtt kérdez, más módosításokat pedig kérdés nélkül végez el, például mentési pillanatképeket, forkokat és forkon belüli módosításokat. A szabályok az [Asszisztenscsevegés](#assistant-chat) résznél olvashatók.

## Asszisztenscsevegés

A **/account/console/ai** címen lévő csevegés egy olyan modellel folytatott beszélgetés, amely a [webkonzollal](/hu/docs/web-console) azonos parancsokkal tudja olvasni és kezelni a szervezet infrastruktúráját. Válaszol például arra, mely adattárak futnak, mikor futottak le utoljára az egyes mentések, vagy van-e valami, ami nem működik rendben, és a válasz alapján cselekszik is.

1. Nyissa meg a csevegést, és írjon be egy kérdést vagy utasítást. A Leállítás megszakítja a még folyamatban lévő választ. A [parancsok](#commands-in-the-text-box) ugyanebbe a mezőbe kerülnek.
2. Ha nem szeretné külön megnevezni az erőforrást, nyissa meg a csevegést egy gép vagy adattár oldaláról, amely az adott elemet kontextusként csatolja.
3. Ha szeretné, válasszon modellt és ráfordítási szintet. Mindkettő alapértéke a szolgáltatói profilból jön, és a következő üzenetre érvényes.
4. Ellenőrizzen minden parancsot, amelyet a csevegés jóváhagyásra visszatart. A csevegés a teljes parancsot mutatja, és egy jóváhagyás egyszer futtatja le azt a parancsot. Egyes jóváhagyásokhoz passkey-érintés kell. A Veszélyes engedélyezés nem terjed ki az AI által javasolt parancsokra ([Jóváhagyások](/hu/docs/config-storage#approvals)).

Az AI tévedhet. Egyes lépések előtt kérdez, más lépések pedig kérdés nélkül is futhatnak: naplókat és fájlokat olvas, mentési pillanatképeket készít, forkokat hoz létre, és visszavonható módosításokat végez egy forkban. A forkban engedélyezett shellparancs ott fájlokat törölhet. Indulás előtt legyen kipróbált biztonsági mentése.

A szerkesztett üzenet korábbi változata megmarad, és a verziónyilakkal válthat az ágak között. A beszélgetések a legutóbbi használat szerint vannak felsorolva, és rögzíthetők, újranyithatók és törölhetők. Egy tárolt beszélgetés megnyitásához a konfigurációnak feloldva kell lennie. A válasz mellett a tokenszámlálók a bemeneti és kimeneti tokeneket mutatják, és ha a Rediacc AI a szolgáltató, egy kreditjelző mutatja az egyenleget.

## Parancsok a szövegmezőben

A csevegés szövegmezője a szavak mellett parancsokat is fogad. A parancs közvetlenül lefut, és egyetlen modell sem kap kérdést. Ez ott is működik, ahol nincs beállítva AI-szolgáltató.

1. Írja be az `rdc` szót és egy szóközt. A mező javaslatokat adó parancssorrá alakul. Vagy írja be a `/` jelet egy menühöz arról, amire a csevegés képes, például a parancsok, a receptek, a futások, egy új csevegés és a súgó. Ha tovább ír, a megfelelő parancsot is megtalálja.
2. A sor futtatásához nyomja meg az Entert. A jóváhagyást igénylő parancs előbb rákérdez, ahogy a konzolban mindenhol. Az a sor, amelyből hiányzik valami, nem fut le, a **Kitöltés űrlapként** pedig helyben megnyitja az űrlapját.
3. Illesszen be több, egyenként `rdc` szóval kezdődő sort, és egy listát kap. Ez az első futtatása előtt megmutat minden lépést és azt, mi áll az útjában, az első sikertelen pedig leállítja a többit.
4. Az utolsó parancs visszahozásához nyomja meg a felfelé nyilat az üres mezőben.

Az `rdc` nélkül beírt ismert parancsot a rendszer csak felajánlja parancsként. Az Enter szavakként küldi el az asszisztensnek. Az **Inkább kérdés az asszisztensnek** ugyanezt teszi egy `rdc` szóval kezdődő sorral.

**Olvassa az asszisztens ezeket a parancsokat?** A következő üzenettel igen: a parancs és a kimenetének legfeljebb 4000 karaktere az AI-szolgáltatóhoz kerül. Ezt minden parancs jelzi, és egyetlen kattintás elrejti az asszisztens elől. A csevegés beállítási menüjében a **Parancsaim elrejtése az asszisztens elől** ezt egy személy összes parancsára megteszi. A tulajdonosok és a rendszergazdák az AI-szolgáltatók oldalán minden tagra beállíthatják.

Azok a parancsok, amelyek nyitott beszélgetés nélkül futnak, a **Parancsaim** alatt találhatók. Az asszisztens ezeket soha nem olvassa.

**Mi fut éppen?** Amíg egy parancs fut, észrevétlenül meghiúsult vagy válaszra vár, ezt egy kis jel mutatja a küldés gomb mellett. A jelre kattintva, vagy az üres mezőbe a `/runs` szöveget beírva a mező fölött egy rövid lista nyílik meg, amelyből minden futás megnyitható. A többi oldalon a jel az asszisztens gombja mellett áll. Az elmúlt 30 nap összes futása a [Futások](/hu/docs/portal-runs) alatt található.

## Portálbeállítások a csevegésben

A csevegés magában a portálban is tud segíteni. Gombokkal és kártyákkal válaszol, amelyeket az oldal rajzol ki, és kattintás előtt semmi sem nyílik meg és nem változik.

1. **Keressen meg egy beállítást.** Kérdezze meg, hol van egy beállítás, például: „Hol adhatok hozzá tagot?”. A válaszban egy **Mutassa meg** gomb van, amely megnyitja az oldalt, és egy pillanatra bekeretezi a beállítást. Ha egy szerepkör nem tud megnyitni egy oldalt, a csevegés megmondja, ki tudja.
2. **Kérjen biztonsági tippeket.** Kérdezze meg: „Mitől lennénk nagyobb biztonságban?”. A tulajdonosok és adminisztrátorok legfeljebb három nyitott pontot látnak a [biztonsági ellenőrzőlistáról](/hu/docs/organization-security), mindegyiket a saját oldalára vezető gombbal. Ezt a listát a böngésző állítja össze, az AI nem látja.
3. **Módosítson egy személyes beállítást.** Kérjen másik portálnyelvet, sötét vagy világos megjelenést, vagy a felugró értesítések be- vagy kikapcsolását. Egy kártya mutatja a régi és az új értéket. A **Módosítás** beállítja, a **Visszavonás** pedig visszaállítja a régi értéket.
4. **Szigorítson egy szabályt.** A tulajdonosok és adminisztrátorok mindenkinek előírhatják a kétlépcsős hitelesítést, vagy rövidebb tétlenségi időt állíthatnak be. A kártya először megmondja, kit érint a szabály, és minden módosításhoz passkey kell. Egy szabályt enyhíteni csak a saját oldalán lehet.

A csevegés nem módosít tagokat, szerepköröket, csomagokat, fizetéseket, jelszavakat vagy a széfet. Megnevezi az oldalt, ahol ezt egy személy elvégezheti. Ne írjon jelszavakat, kulcsokat vagy helyreállítási kódokat a csevegésbe, mert a csevegést tároljuk.

## AI-szolgáltatók

A **/account/console/ai-providers** címen lévő lista határozza meg, mely modelleket használhatja az asszisztens. A szolgáltató egy profil: egy sablon (például Anthropic vagy egyéni végpont), egy alap URL, egy modell, egy maximális kimeneti méret és egy nem kötelező alapértelmezett ráfordítási szint. A kulcsok a titkosított konfigurációba kerülnek, és a fiókkiszolgáló csak titkosított formában tárolja őket. A csevegéshez az üzemeltetett parancsszolgáltatás csak a használatban lévő szolgáltató kulcsát nyitja meg a munkamemóriájában ([mit nyit meg, és mennyi időre](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Saját üzemeltetésű parancsszolgáltatás esetén a Rediacc nem tudja megnyitni őket.

1. Válassza a **Szolgáltató hozzáadása** lehetőséget, töltse ki a profilt, és mentse. A Szerkesztés egy meglévő profilt módosít, az üresen hagyott kulcs pedig megtartja a tároltat.
2. Válassza a **Tesztelés** lehetőséget. A teszt valódi hívást indít, amelynek használnia kell egy teszteszközt, és választ kell adnia. Az eredmény megmutatja a sikert vagy a hibát az okkal, a HTTP-állapotot, a késleltetést és az észlelt képességeket (streaming, eszközök).
3. A **Legyen alapértelmezett** gombbal állíthatja be, melyik profillal induljon az asszisztens. Az **Eltávolítás** törli a profilt a konfigurációból.

A szolgáltatók egy konfigurációhoz tartoznak. A szervezeti szolgáltatók minden olyan csapatra érvényesek, amelynek nincs sajátja, a csapat saját szolgáltatói pedig elsőbbséget élveznek az adott csapatnál. A tulajdonosok és adminisztrátorok a szervezet szolgáltatóit kezelik, a csapatadminisztrátorok a saját csapatukét. Az ugyanezen az oldalon lévő modellirányelv-blokk korlátozza, hogy a tagok mely modelleket használhatják.

Az asszisztens minden üzenettel elküldi a modellnek a portál nyelvét és az író személy szerepkörét. Egy tulajdonos vagy adminisztrátor bekapcsolhatja, hogy a személy neve, a csapatai neve és a szervezet neve is elküldésre kerüljön. Ez kezdetben ki van kapcsolva. A bekapcsolásához passkey szükséges. E-mail-címeket nem teszünk hozzá. A modell megismételheti ezeket az adatokat egy válaszban, a válaszok pedig a csevegéssel együtt mentésre kerülnek.

## Rediacc AI

A Rediacc AI az Enterprise csomaghoz tervben van, de még nem elérhető. Vele a szervezetnek nincs szüksége saját szolgáltatói kulcsra. A modellt a Rediacc választja ki, a kéréseket pedig kreditekkel kell fizetni. Az Enterprise csomagban lesz elérhető, a modell szolgáltatója által engedélyezett országokban.

1. Amikor elérhetővé válik, egy tulajdonos vagy adminisztrátor megnyitja a **/account/ai-credits** oldalt, és a szervezet nevében elfogadja a Rediacc AI-ról szóló szöveget. A tagok elolvashatják a szöveget.
2. A hozzájárulás visszavonható ugyanezen az oldalon vagy a [contact@rediacc.com](mailto:contact@rediacc.com) címre küldött e-mailben. Ekkor a Rediacc AI leáll a szervezet számára.

A csevegésre az Anthropic Ireland, Limited válaszol, a továbbítást pedig a Cloudflare, Inc. végzi. Ők a Rediacc aladatfeldolgozói, és az [Adatfeldolgozási megállapodás](/hu/data-processing-agreement) megnevezi őket. Az ismert titkokat előtte elfedjük; az ismeretlen titkokat és a személyes adatokat nem. A hat karakternél rövidebb titkokat nem mindig fedjük el. Ne használja a Rediacc AI-t a személyes adatok különleges kategóriáival (például egészségügyi adatokkal) vagy szakmai titoktartás alá eső információkkal. Az [Adatkezelési tájékoztató](/hu/privacy-policy) megmondja, mennyi a szöveg és a nyilvántartások megőrzési ideje.

## AI-használat és -kreditek

A **/account/ai-credits** oldal, amely a fiókbeállítások AI lapjaként jelenik meg, a modellhasználatot és a Rediacc AI kreditegyenlegét mutatja.

1. Válasszon időszakot. Ez az összes táblázatra érvényes.
2. Nézze meg a használatot nap, modell és tag szerint: hívások, sikertelen hívások, valamint bemeneti, kimeneti és gyorsítótárazott tokenek. A tulajdonosok és adminisztrátorok minden tagot látnak, a tagok csak a saját adataikat.
3. Az időszak letöltéséhez válassza a **CSV exportálása** lehetőséget.

Azoknál a csomagoknál, amelyek tartalmazzák a Rediacc AI-t, a kredittételek mutatják, mennyi kreditet kapott a szervezet, mikor járnak le az egyes tételek, és mi az állapotuk (aktív, lejárt vagy visszatérített). Az alacsony egyenleget a rendszer jelzi, új kreditek pedig a támogatáson keresztül adhatók hozzá. Az oldal jelzi azt is, ha a Rediacc AI ki van kapcsolva a szervezetnél, vagy mindenkinél szünetel. A szervezet saját szolgáltatói kulcsaival történő használat is itt jelenik meg.

## Kapcsolódó oldalak

- [Ügynöki műveletek](/hu/docs/agentic-operations)
- [Webkonzol](/hu/docs/web-console)
- [Konfigurációtár](/hu/docs/config-storage)
