---
title: Biztonsági közlemények
description: Hogyan jutnak el a biztonsági közlemények a csapathoz, hogyan történik a kitettség ellenőrzése, ki hagyja jóvá a javítást, és hogyan szabályozható, mi érkezik.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: hu
sourceHash: "07c071a3bfbb96a4"
---

# Biztonsági közlemények

A Rediacc figyeli a nyilvános sebezhetőségi forrásokat, kiválogatja a lényeges bejegyzéseket, és ügyként juttatja el őket az egyes csapatokhoz. Az ügy rögzíti, hogy a csapat konténerei érintettek-e, ki foglalkozik vele, és melyik javítást választották és hagyták jóvá.

## Források és a szerkesztett hírcsatorna

- A **forrásrekordok** az OSV adatbázisból és a CISA ismerten kihasznált sebezhetőségeket tartalmazó listájából származnak. Az el nem érhető forrást a rendszer „adott időpont óta nincs lekérve” jelzéssel mutatja, soha nem tisztaként.
- A **szerkesztett közlemények** a Rediacc közzétett bejegyzései: érintett összetevők és verziók, kitettségi próba, javítási utasítás, súlyosság és az ismert kihasználtság jelzője. Aláírt hírcsatornaként érkeznek, és minden bejegyzés aláírását a felhasználás előtt ellenőrzik.

Az elszigetelt hálózatban lévő telepítések az `rdc advisory import <file>` paranccsal importálnak hírcsatornafájlt.

## Beállítások

A beállításokban a **Biztonsági közlemények** kártyán megadható a minimális súlyosság, a kihagyandó összetevők, és hogy érkezzenek-e körüzenetek. A körüzenet minden csapathoz eljut, mert az érintettség az ellenőrzésig ismeretlen. Alapértelmezés szerint a tulajdonost és a csapatadminisztrátorokat éri el, és minden felhasználó leiratkozhat róla. A stackcímkékkel rendelkező csapatok a címkéikhez illő közleményeket is megkapják ([Ügynöki műveletek](/hu/docs/agentic-operations#stack-labels)).

## Az ügyek táblája

Az `/account/advisories` oldal felsorolja a csapat ügyeit a súlyossággal, az állapottal, az érintett adattárakkal és az eredményekkel, azzal, hogy ki vállalta el, a közös csevegéssel és a függőben lévő kérdésekkel.

| Művelet | Hatás |
|---|---|
| **Ellenőrzés most** | Lefuttatja a kitettség-ellenőrzést |
| **Javítás AI-val** | A hozzájáruló kattintás, amely elindítja a modellt a tag saját szolgáltatójánál |
| **Elvállalás** | A tagot jelöli meg az ügy gazdájaként; a többiek látják, ki az, és csatlakozhatnak a csevegéshez |
| **Kihagyás**, **Elhalasztás** | Indokkal lezárja az ügyet, vagy 1, 7 vagy 30 napra elrejti |

## Kitettség-ellenőrzés

Az `rdc advisory check <advisory-id> [<repo-ref>...]` a közlemény próbáját futtatja a konténereken, modellhívás nélkül, és minden konténerhez eredményt ad: kitett, sebezhető, de nem elérhető, nem érintett, vagy ismeretlen (ezt soha nem kezeli biztonságosként). Lásd: [Biztonsági közlemények: ellenőrzések és javítások](/hu/docs/security-advisories-fixes#exposure-check).

## Javítási stratégiák

A [stratégiák](/hu/docs/security-advisories-fixes#strategies) meg vannak határozva, mindegyiknél feltüntetve az adatvesztés. Az ezeket felkínáló kérdéskártya tervezett, még nincs bekötve.

## Jóváhagyások

Ma az asszisztens az ügy csevegésében ugyanúgy működik, mint bármely más csevegésben: egyes lépések előtt kérdez, más lépések pedig kérdés nélkül is futhatnak ([Asszisztenscsevegés](/hu/docs/ai-console#assistant-chat)). Tervezett, még nincs bekötve: egy csapatadminisztrátor válaszol a stratégiáról, a jóváhagyás hatóköréről és minden adatvesztéssel járó döntésről, az első válasz érvényes, és a válaszoló nevével együtt rögzül.

Ha ez be lesz kötve, egy jóváhagyás egyetlen lépésre, a választott stratégia összes adatbiztos lépésére egy adattárnál, ugyanarra a stratégiára minden érintett adattárnál, vagy a közlemény biztonságos lépéseire adott állandó engedélyre terjedhet ki megnevezett adattárakon. A jóváhagyás a tervhez kötött, ezért más tervhez saját jóváhagyás kell, és 24 óra után lejár. Az adatvesztéssel járható lépés soha nincs előre jóváhagyva: futáskor rákérdez, és semmilyen engedély nem váltja ki.

### Jóváhagyás riasztásból

1. Nyissa meg a riasztást, amely a kéréssel az `/account/approve/` oldalra visz.
2. Olvassa el a tervet, amely bármilyen kérdés előtt megjelenik.
3. Hagyja jóvá a kéréshez kötött passkey-jel. Passkey nélkül a bejelentkezett munkamenet és egy további megerősítő ellenőrzés szolgál erre.

Ugyanez az oldal hagyja jóvá a CLI által kezdeményezett parancsokat, egy egyeztető kóddal. Csak akkor hagyja jóvá, ha megegyezik azzal a kóddal, amely ott látható, ahol a parancs futott. A lejárt kérés nem hagyható jóvá.

## Szerkesztés (root)

Az `/account/admin/advisories` a root telepítés szerkesztőoldala. Felsorolja a forrásrekordokat, szerkeszti a szerkesztett közleményeket, próbamintákon előnézetet ad róluk, és közzéteszi vagy visszavonja őket. A **Vázlat AI-val** Rediacc-krediteket használ. A körüzenet-jelző minden csapatnál ügyet nyit.

## Kapcsolódó oldalak

- [Biztonsági közlemények: ellenőrzések és javítások](/hu/docs/security-advisories-fixes)
- [Ügynöki műveletek](/hu/docs/agentic-operations)
- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
