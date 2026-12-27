---
title: "Szervezeti biztonság"
description: "Nézze meg, mely tagoknál van kétlépcsős hitelesítés, tegye kötelezővé az egész szervezetben, és állítsa vissza a felfüggesztett tag hozzáférését."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: hu
sourceHash: "72a446ccf3fef951"
---

# Szervezeti biztonság

A portál Szervezeti biztonság oldala olyan védelmeket állít be, amelyek a szervezet minden tagjára érvényesek. Ez az oldal a tagok kétlépcsős hitelesítésének állapotával, a szervezeti szintű kétlépcsős követelménnyel, a portálmunkamenetek, tokenek, ügynökengedélyek és felügyelet nélküli időablakok korlátaival, a meghívható domainekkel, a kötelező biztonsági e-mailekkel, a három biztonsági szinttel, az ellenőrzőlistával, a visszatartott módosításokkal és a megfelelőségi exporttal foglalkozik.

## A tagok kétlépcsős állapota

A tulajdonosok és az adminisztrátorok a Tagok oldalon egy 2FA oszlopot látnak. Minden tagnál TOTP, Passkey vagy Nincs szerepel, a 2FA nélkül szűrő pedig csak azokat a tagokat listázza, akiknek egyik sincs. Aki nem tulajdonos vagy adminisztrátor, nem látja az oszlopot, és a tagok lekérése sem tartalmazza a mezőt.

A tag bármely konfigurációs identitásához kötött passkey ugyanúgy kétlépcsős hitelesítésnek számít, mint egy hitelesítő alkalmazás.

## Tartalék kódok

Miután a kétlépcsős hitelesítés beállítása megjelenítette a tartalék kódokat, az **Elmentettem a kódjaimat** gomb rögzíti, hogy a tag eltette őket. A kódok újragenerálásakor a megerősítés törlődik. A biztonsági ellenőrzőlistán A tartalék kódok el vannak mentve sor ezt a megerősítést követi. Lásd [Fiókbiztonság és API](/hu/docs/account-security).

## Kétlépcsős hitelesítés megkövetelése

Egy tulajdonos vagy adminisztrátor a Szervezeti biztonság oldalon kapcsolja be a Kétlépcsős hitelesítés megkövetelése beállítást, vagy ezt passkeyjel erősíti meg az [asszisztenscsevegés](/hu/docs/ai-console#portal-settings-in-the-chat) egyik kártyáján. A módosításhoz három dolog kell:

- A műveletet végzőnél be van kapcsolva a kétlépcsős hitelesítés. Ennek hiányában a kérést a rendszer elutasítja.
- Emelt jogosultságú munkamenet.
- 1 és 30 nap közötti türelmi idő, alapértelmezés szerint 14. A türelmi idő későbbi módosítása nem mozdítja el a már futó határidőt.

A bekapcsolás a határidőt a bekapcsolás időpontjára plusz a türelmi időre állítja, és az oldal ezt a dátumot a módosítás megerősítése előtt megmutatja. Annál a szervezetnél, amely soha nem módosította a beállítást, a követelmény ki van kapcsolva.

Minden módosítás egy `org.security.setting_changed` eseményt ír a régi és az új értékkel. A követelmény bekapcsolása vagy a türelmi idő rövidítése azonnal érvénybe lép; a kikapcsolás vagy a türelmi idő meghosszabbítása lazítja a szervezet védelmét, ezért a módosítás jóváhagyásig visszatartva marad (lásd [Visszatartott módosítások](#held-changes)).

## Türelmi idő és felfüggesztés

Amíg a követelmény be van kapcsolva, minden tag a következő három állapot egyikében van:

| Állapot | Jelentés |
|---|---|
| Megfelelő | Van TOTP-je vagy passkey-je, vagy tulajdonos. |
| Türelmi idő | Egyik sincs, és a határidő még nem járt le. |
| Felfüggesztett | Egyik sincs, és a határidő lejárt. |

Aki a követelmény bekapcsolása után csatlakozik, a csatlakozás napjától a teljes türelmi időt megkapja. A tulajdonosokat soha nem függesztik fel.

A felfüggesztés csak az adott szervezetre vonatkozik. A tagság, a csapatok és az adatok megmaradnak, és ugyanaz a személy teljes hozzáféréssel rendelkezik azokban a szervezetekben, amelyek nem követelik meg a kétlépcsős hitelesítést. A felfüggesztett tag a szervezetre irányuló minden kérésnél `ORG_TWO_FACTOR_REQUIRED` elutasítást kap: portáloldalak, konfigurációk, API-tokenek és ügynökengedélyek. A bejelentkezés, a fiókbeállítások, a kétlépcsős hitelesítés beállítása, a szervezetek listája, a szervezetváltás és a szervezetből való kilépés továbbra is elérhető.

A portálon a felfüggesztett tag egy beállítási képernyőt lát, amely a fiókbeállításokra mutat. A CLI-ben a parancs egy sorral leáll, amely megnevezi a szervezetet és a beállítás URL-jét.

## Emlékeztető e-mailek

A kétlépcsős hitelesítés nélküli tagok levelet kapnak a követelmény bekapcsolásakor, majd a határidő előtt 7, 3 és 1 nappal. 7 napos vagy rövidebb türelmi idő esetén elmarad a bekapcsoláskori levél és azok az emlékeztetők, amelyek a bekapcsolás elé esnének: az első levél annak az időszaknak felel meg, amelybe a bekapcsolás esik, 4–7 napos türelmi időnél a 7 napos emlékeztető, 2–3 napnál a 3 napos, 1 napnál pedig az 1 napos emlékeztető. A határidő után egy felfüggesztési értesítés következik. A tulajdonosok és az adminisztrátorok a határidőkor egy összesítő levelet kapnak a felfüggesztett tagok nevével. Minden levél egyszer megy ki.

## A hozzáférés visszaállítása

A felfüggesztett tag a fiókbeállításokban bekapcsolja a TOTP-t, vagy hozzáad egy passkey-t. A hozzáférés a következő kérésnél visszatér, új bejelentkezés nélkül. A tag tokenjei és ügynökengedélyei ugyanebben a pillanatban újra működnek.

A kétlépcsős hitelesítést megkövetelő szervezet tulajdonosa nem kapcsolhatja ki a sajátját. Előbb kapcsolja ki a követelményt.

A követelmény kikapcsolása törli a határidőt.

## Munkamenetkorlátok

A portál munkamenetkorlátai kártya határozza meg, meddig élhet egy portálmunkamenet:

- **Tétlenségi időkorlát.** 15 és 10 080 perc között, billentyűleütés vagy mutatómozgás nélkül. A nyitott lap háttérbeli lekérdezése nem számít tevékenységnek.
- **Munkamenet élettartama.** 1 és 8760 óra között a bejelentkezéstől számítva, akár aktív a munkamenet, akár nem.

Mindkét korlát alapértelmezés szerint ki van kapcsolva, és az üres mező kikapcsolja. A több szervezethez tartozó tagra az összes közül a legszigorúbb korlát érvényes.

A portál legfeljebb 15 percenként újítja meg a munkamenetét, és minden megújításnál mindkét korlátot ellenőrzi. A korlátot túllépő munkamenet véget ér, a bejelentkezési oldal megnevezi az okot (tétlenség vagy élettartam), és egy `auth.session.expired` esemény íródik. A CLI-bejelentkezések API-tokenek, ezért rájuk az alábbi tokenkorlát érvényes.

## Tokenek, engedélyek és felügyelet nélküli működés korlátai

A Tokenek, engedélyek és felügyelet nélküli működés korlátai kártya beállítja, hogy a szervezetben az egyes hitelesítő adatok legfeljebb meddig érvényesek:

| Korlát | Tartomány | Alapértelmezés |
|---|---|---|
| API-token maximuma | 1–365 nap | 365 nap |
| Minden API-tokennek le kell járnia | be vagy ki | ki |
| Ügynökengedély maximuma | 1–30 nap | 30 nap |
| Felügyelet nélküli időablak maximuma | 0–24 óra, a 0 kikapcsolja | 24 óra |

A korláton túlmutató kérést a rendszer `ORG_TTL_FLOOR` hibával utasítja el, amely megnevezi a maximumot: túl hosszú ideig érvényes API-token, lejárat nélküli token, miközben a lejárat kötelező, túl hosszú ügynökengedély, vagy a maximumnál hosszabb felügyelet nélküli időablak. Az új ügynökengedély 7 napig érvényes, vagy a maximumig, ha az rövidebb. A 0 órás maximum minden felügyelet nélküli időablakot elutasít. A CLI-bejelentkezési token legkésőbb az API-token maximumánál jár le.

A korlát csökkentése a már kiadottakat is lerövidíti. Minden hosszabb API-token és ügynökengedély a mostantól számított új maximumnál jár le, a nyitott felügyelet nélküli időablak pedig a kezdete plusz az új maximum időpontjában ér véget. A lejárat kötelezővé tétele minden lejárat nélküli tokennek a mostantól számított maximumnál ad lejáratot. Semmi nem hosszabbodik meg soha.

## Meghívható domainek

A Meghívható domainek kártya korlátozza, ki csatlakozhat. Ha meg van adva lista, a rendszer elutasítja a listán kívüli címre szóló meghívást, és az ilyen címmel történő meghíváselfogadást is, mindkettőt `INVITE_DOMAIN_NOT_ALLOWED` hibával.

- Az `example.com` csak az example.com címeit engedi.
- A `*.example.com` az olyan aldomaineket engedi, mint az `eu.example.com`, de sem magát az example.com domaint, sem a hasonmásokat, mint az `example.com.evil.io`.
- Az összehasonlítás nem különbözteti meg a kis- és nagybetűket.

Az üres lista bármely domaint enged, ez az alapértelmezés. A listán kívüli, már meglévő tagok megmaradnak, a partnermeghívásokat pedig a rendszer nem ellenőrzi.

## Kötelező biztonsági e-mailek

Öt biztonsági levél minden felhasználó számára választható: új eszközről történő bejelentkezés, jóváhagyott eszközkód, létrehozott API-token, sikertelen bejelentkezések miatti zárolás és visszavont munkamenet. A szervezet bármelyiket kötelezővé teheti. A leiratkozott tag a kötelező levelet ettől még megkapja, és az Értesítési beállítások oldal a kapcsolóját zárolva mutatja, a megkövetelő szervezet nevével. Az a felhasználó, aki nem tartozik ilyen szervezethez, megtartja a saját választását.

## Biztonsági szintek

A Biztonsági szint kártya három előbeállítást kínál. A Standard az, ami a szervezetnek van, mielőtt bármit módosít, kivéve a kétlépcsős türelmi időt, amely 14 napról indul. A Megerősített és a Szigorú egyenként szigorúbb alsó határt szab az alábbi beállításokra. Az értékek úgy szerepelnek, ahogyan a megfelelőségi export írja őket: az `off` azt jelenti, nincs korlát, a `none` üres lista, a `≤ 60` pedig percben megadott felső határ.

| Beállítás | Exportkulcs | Standard | Megerősített | Szigorú |
|---|---|---|---|---|
| Kétlépcsős hitelesítés megkövetelése | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Kétlépcsős türelmi idő (nap) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Munkamenet tétlenségi időkorlátja (perc) | `session.idleMinutes` | `off` | `720` | `60` |
| Munkamenet élettartama (óra) | `session.absoluteHours` | `off` | `168` | `24` |
| API-token maximuma (nap) | `token.apiMaxDays` | `365` | `90` | `30` |
| Az API-tokeneknek le kell járniuk | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Ügynökengedély maximuma (nap) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Felügyelet nélküli időablak maximuma (óra) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Kötelező biztonsági e-mailek | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Tár tétlenségi zárolásának maximuma (perc) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Jóváhagyási időablak maximuma (perc) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Veszélyes engedélyezés | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Újbóli meghívás kulcscsere után | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| A megerősítés minimuma | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Letiltott AI-módok | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH-belépő időhorizontja (nap) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Adattár átvétele másik szervezet által | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Az adattár átvételének beállítása határozza meg, hogyan vehet át egy másik fizetős szervezet egy ehhez a szervezethez kötött adattárat: az adattár kulcsának igazolásával, majd 7 vagy 30 nappal a tiltakozásra, vagy csak egy tulajdonos vagy a támogatás jóváhagyásával. A kulcs igazolásával történő átvétel még nem érhető el, ezért ma az átadáshoz minden szinten szükség van erre a jóváhagyásra.

A Megerősített és a Szigorú szint néhány biztonsági levelet kötelezővé is tesz. A konfigurációtár beállításai csak arra a szervezetre érvényesek, amelyiknek van ilyen tára. Az előbeállítás soha nem érinti az ellenőrzőlista védelmeit, például a passkey-követelményt vagy a biztonsági kapcsolattartót.

## Egyéni és megfelelés

A kártya mutatja az aktuális címkét és azt, hogy a szervezet minek felel meg. A Megfelel a legmagasabb szint, amelynek minden alsó határát a jelenlegi értékek teljesítik. A címke az alkalmazott szint, amíg annak minden alsó határa teljesül. Ha egy beállítást az alkalmazott szint alsó határánál lazább értékre állítanak, a címke Egyéni lesz, a szinten túli szigorítás pedig megtartja a címkét. Egyéni esetén minden beállítás külön módosítható.

Az a szervezet, amely soha nem alkalmazott szintet, egyszer megkapja annak a szintnek a jelölését, amelynek megfelel; a beállításaiból semmi nem változik.

## Előnézet és alkalmazás

Egy szint kiválasztása előnézetet mutat, mielőtt bármi változna: minden módosuló beállítást a régi és az új értékkel, valamint a hatást:

- a kétlépcsős hitelesítés nélküli tagok és a kapott türelmi idő;
- a következő megújításkor véget érő munkamenetek és azok tagjai;
- a lerövidülő API-tokenek és ügynökengedélyek, valamint a véget érő felügyelet nélküli időablakok;
- azok a tagok, akiknek a letiltott levelei kötelezővé válnak;
- a korlátok közé szorított tagi tétlenségi zárolási beállítások.

A megerősítés pontosan az előnézetben látott tervet alkalmazza, és emelt jogosultságú munkamenet kell hozzá. Ha az előnézet óta egy érték megváltozott, az alkalmazást a rendszer `LEVEL_PREVIEW_STALE` hibával elutasítja, és új előnézet kell. A terv által szigorított beállítások azonnal érvénybe lépnek; a lazítottak együtt, egy visszatartott módosításként várnak. A megerősítés minimuma és az AI-módok listája a lepecsételt konfigurációs irányelvhez tartozik, amelyet a kiszolgáló nem tud írni, ezért az alkalmazás ezeket függőben hagyja, amíg egy feloldott konfigurációtárból el nem mentik őket. A szint csak akkor rögzül, ha minden eleme alkalmazva van: amíg egy lépés függőben van vagy egy módosítás vissza van tartva, a címke a korábban rögzített szintet követi (lásd [Egyéni és megfelelés](#custom-and-meets)), és a szint újbóli alkalmazása, miután az a rész érvénybe lépett, rögzíti azt.

## Biztonsági ellenőrzőlista

A Biztonsági ellenőrzőlista kártya azokat a védelmeket sorolja fel, amelyeket egyetlen előbeállítás sem állít be, mindegyiket állapottal, és amíg nyitott, egy javító linkkel:

- a konfigurációtár feloldásához kötelező passkey;
- külön jóváhagyó kulcs;
- csapatelkülönítés és annak kikényszerítése a gépen;
- biztonsági kapcsolattartó;
- tulajdonosi helyreállítás: egy második tulajdonos vagy adminisztrátor, vagy egy, a tulajdonosnál lévő helyreállítási készlet;
- a tulajdonos és minden hitelesítő alkalmazást használó adminisztrátor elmentette a tartalék kódokat;
- kétlépcsős hitelesítés minden tulajdonosnál és adminisztrátornál;
- meg vannak adva a meghívható domainek.

Egy sor lehet kész, teendő, még nem elérhető (olyan védelem, amelyet a Rediacc egyelőre nem kínál, például IP-engedélyezőlista vagy auditexport) vagy nem alkalmazható (konfigurációtár-sor olyan szervezetben, amelynek nincs konfigurációtára, vagy csapatelkülönítés olyan szervezetben, amely soha nem tért át rá, mivel az átállás ebben a verzióban nem érhető el). Az [egyszeri bejelentkezés](/hu/docs/single-sign-on), a SCIM és az ellenőrzött domainek nem kötelezők: mindegyik akkor kész, amikor már használatban van, addig nem alkalmazható, és nem változtat a pontszámon. A pontszám a teljesített súly az alkalmazható súlyhoz viszonyítva, 100-as skálán, az összes sor és minden szintbeállítás alapján; egy szintbeállítás akkor számít teljesítettnek, ha eléri a Megerősített alsó határát, vagy annál szigorúbb.

## Visszatartott módosítások

A szintbeállítást lazító módosítás nem lép azonnal érvénybe, bármelyik oldalon történik is: a szervezeti beállításokban, a konfigurációtár munkamenet-, jóváhagyási és SSH-belépő beállításaiban, a Veszélyes engedélyezésnél, az újbóli meghívás kapcsolójánál, az irányelvbejegyzésben vagy egy szint alkalmazásakor. Kétféle, szint nélküli beállítást ugyanígy visszatart a rendszer: a csatlakoztatott AI-k általi törlések elleni kapcsolót és az arra vonatkozó korlátokat, hogy ki érheti el az alkalmazásokat. A válasz HTTP 202 változatlan értékekkel, a módosítás pedig a Függőben lévő biztonsági módosítások kártyán jelenik meg.

- Egy második tulajdonos vagy adminisztrátor (nem a javaslattevő) kétlépcsős hitelesítéssel és emelt jogosultságú munkamenetben hagyja jóvá, és azonnal érvénybe lép.
- Az a szervezet, ahol nincs második tulajdonos vagy adminisztrátor, 24 óra után alkalmazza, hacsak egy tulajdonos vagy adminisztrátor előbb vissza nem vonja.
- A visszatartott módosítás 7 nap után lejár, és semmit nem alkalmaz.

A szigorítás azonnal érvénybe lép. A passkey-követelmény, a külön jóváhagyó kulcs és a meghívható domainek mindkét irányban azonnal érvénybe lépnek. Bármely módosítás javaslásához a javaslattevő saját kétlépcsős hitelesítése szükséges.

## Eltérési riasztások

Amikor egy lazítás érvénybe lép, vagy a címke Egyéni lesz, egy `org.security.posture_drift` esemény rögzíti a régi és az új címkét, a beállításokat, a műveletet végzőt és a jóváhagyót. Minden tulajdonos értesítést kap, minden tulajdonos és a biztonsági kapcsolattartó pedig levelet. A riasztás kötelező: semmilyen értesítési beállítás nem kapcsolja ki.

## Megfelelőségi export

A Megfelelőségi export kártya a tulajdonosoknak és adminisztrátoroknak JSON- vagy CSV-fájlt tölt le: beállításonként egy sor a jelenlegi értékkel, az egyes szintek értékeivel, a címkével és a megfeleléssel, a SOC 2 és ISO 27001 kontrollokkal, valamint az utolsó módosítással, annak végrehajtójával és jóváhagyójával, utána az ellenőrzőlista sorai és a pontszám. Minden letöltés egy `org.security.exported` eseményt ír. A [SOC 2](/hu/docs/legal-soc2) és az [ISO 27001](/hu/docs/legal-iso27001) oldal minden exportkulcsot a kontrolljaihoz rendel.
