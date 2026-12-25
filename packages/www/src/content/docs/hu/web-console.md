---
title: Webkonzol
description: A teljes rdc CLI futtatása a böngészőből űrlapokkal, erőforrás-választókkal, jóváhagyásokkal és futtatási előzményekkel
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: hu
sourceHash: "ce58fbd1a08359b1"
---

# Webkonzol

A webkonzol az `rdc` CLI böngészős felülete az `/account/console` címen. A CLI-szerződésből készül, ezért minden parancsnak van űrlapja ellenőrzéssel és erőforrás-választókkal, az új parancsok pedig automatikusan megjelennek. Azoknál a parancsoknál, amelyek [proxyn keresztül is futtathatók](/hu/docs/proxy-and-executor#what-can-run-through-a-proxy), Futtatás gomb is van.

A konzol fizetős funkció, a Free csomagban rejtett, és szerepkörhöz kötött, így a szervezet adminisztrátora dönti el, ki látja.

## A konfiguráció feloldása

A konzol a gépeket, adattárakat és egyéb erőforrásokat a titkosított [konfigurációtárból](/hu/docs/config-storage) olvassa, és a böngészőben fejti vissza őket.

- **Zárolva** a parancskatalógus és minden űrlap böngészhető.
- **Feloldva** a parancsok futtathatók, a választók pedig a konfigurációból töltődnek. A feloldás feloldókulccsal vagy a helyreállítási kóddal történik.

Egyetlen feloldás minden megnyitott lapot kiszolgál, és az újratöltés után is feloldva marad. A titkok maszkolva jelennek meg, és egyszerre egy érték jeleníthető meg, 2 percre. A konfiguráció kérésre, kijelentkezéskor vagy a tag által választott tétlenségi idő után zárolódik (5 perctől 4 óráig, alapértelmezés szerint 30 perc), a szervezet által meghatározott felső korláton belül. Ha egy csapatnak több konfigurációja van, a konzol a csapat alapértelmezettjét nyitja meg. Lásd [Konfigurációk csapatonként](/hu/docs/config-storage#configs-per-team).

## Parancs futtatása

1. Keresse meg a parancsot a katalógusban vagy a parancspalettával (Cmd-K vagy Ctrl-K).
2. Töltse ki az űrlapot. A választók a gépeket, adattárakat, datastore-okat, tárhelyeket, fürtöket, felhőszolgáltatókat és mentési stratégiákat listázzák, és a kézzel beírt érték is elfogadott.
3. Kattintson a **Futtatás** gombra. A parancs és a konfiguráció azon részeinek kulcsai, amelyeket a szolgáltatás a parancshoz megnyit, titkosítva jutnak el a parancsszolgáltatáshoz, a kimenet pedig visszaáramlik. Lásd: [mit nyit meg az üzemeltetett parancsszolgáltatás, és mennyi időre](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Az űrlapon látható, egyenértékű CLI-parancssort terminálba vagy szkriptbe másolhatja.

A választók egymástól függően szűrnek: egy gép kiválasztása arra a gépre szűkíti az adattárválasztót, a hivatkozásépítő pedig `name:tag@machine` alakot állít össze. Egyes választók élőben futtatnak egy parancsot, például egy gép konténereihez.

Sok konfigurációt módosító parancs, például a `config set` vagy a `machine add`, szintén a parancsszolgáltatáson fut. A szolgáltatás visszaadja a módosítást, a böngésző pedig ellenőrzi és menti. Az ott nem futtatható parancsok, például a `config edit`, a konzol konfigurációszerkesztőjébe kerülnek, ahol a módosítás titkosítva jut a tárba. Hogy mely parancsok futnak távolról, azt a [Proxy és végrehajtó](/hu/docs/proxy-and-executor) oldal írja le.

## Jóváhagyások

A veszélyes parancs adatot módosít vagy töröl egy gépen vagy adattárban, és jóváhagyást igényel.

- **Biztonságos mód (alapértelmezett).** A konzol megmutatja a teljes parancsot, és a jóváhagyó kulcs egyetlen érintését kéri, amely arra a parancsra egyszer érvényes.
- **Veszélyes engedélyezés.** Ha a szervezet engedélyezi, a tag 15 perctől 8 óráig bekapcsolhatja. Egy sáv mutatja a befejezés idejét, és a konfiguráció zárolásakor hamarabb véget ér.
- **Nem terjed ki rá.** A grand adattárak és a teljes adattárak törlése a Veszélyes engedélyezés bekapcsolt állapotában is kérdez, és a Veszélyes engedélyezés nem terjed ki az AI által javasolt parancsokra. Az AI egyes lépések előtt megkérdezi a tagot, más lépések pedig kérdés nélkül is futhatnak.

Alapértelmezés szerint a feloldó passkey jóváhagyásra is szolgál. Lásd [Feloldókulcsok és jóváhagyó kulcsok](/hu/docs/config-storage#unlock-keys-and-approval-keys).

## Gép hozzáadása

A parancsszolgáltatás csak rögzített gazdagép-azonosságú gépekhez kapcsolódik. Új gépnél a konzol megmutatja az ujjlenyomatot, és egy adminisztrátor egyszer megerősíti. A megváltozott gazdagépkulcsot a szolgáltatás elutasítja, amíg egy adminisztrátor meg nem erősíti az újat.

## Navigálás

- Az **erőforrásoldalak** a gépeket, adattárakat és feladatokat listázzák, a parancsok pedig műveletekként kapcsolódnak hozzájuk.
- A **futtatási előzmények** munkamenetenként megőrzik a korábbi futtatásokat, a kimenet áttekintéséhez és az azonos paraméterekkel való újrafuttatáshoz.

## Kapcsolódó oldalak

- [Konfigurációtár](/hu/docs/config-storage)
- [Proxy és végrehajtó](/hu/docs/proxy-and-executor)
- [Biztonsági modell](/hu/docs/security-model)
