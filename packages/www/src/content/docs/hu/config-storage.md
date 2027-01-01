---
title: Konfigurációtár
description: A CLI konfigurációinak titkosított szinkronizálása eszközök és csapattagok között, feloldókulcsokkal, jóváhagyásokkal és csapatonkénti konfigurációkkal
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: hu
sourceHash: "3e4b39aca00657ee"
---

# Konfigurációtár

A konfigurációtár szinkronban tartja a szervezet CLI-konfigurációit az eszközök és a csapattagok között. A konfigurációkat feltöltés előtt az eszköz titkosítja, így a kiszolgáló csak titkosított adatot tárol, és sosem birtokol olyan kulcsot, amely bármelyiket megnyitná. A [Biztonság](/hu/docs/config-storage-security) oldal leírja, mi ellen véd ez, és mi ellen nem.

## Hogyan működik

- **Szervezeti kulcs.** Egyetlen kulcs titkosítja minden csapat konfigurációit, kivéve, ha a [csapatelkülönítés](#team-isolation) be van kapcsolva. Minden tagnak van egy lepecsételt másolata.
- **Feloldási módok.** Egy feloldókulcs, vagyis egy passkey, amely megnyitja a széfet, vagy a helyreállítási kód. Bármelyik megnyitja a konfigurációt.
- **Jóváhagyó kulcsok.** Bármilyen passkey. A veszélyes parancsokat írja alá, a konfigurációt sosem nyitja meg.

A feloldás eszközönként történik. Egyetlen feloldás után a napi CLI-munkához nem kell a passkey-t érinteni.

## Beállítás

Előfeltételek: kétlépcsős hitelesítés a fiókon, PRF-támogatású passkey-szolgáltató (vagy telefon QR-kóddal), valamint Chrome 133+, Edge 133+, Firefox 130+ vagy Safari 17+.

1. Nyissa meg a portál beállításai között a **Széf** oldalt, és kattintson a **Széf beállítása** gombra.
2. Regisztráljon egy feloldókulcsot, és kattintson a **Konfigurációtár létrehozása** gombra.
3. Mentse el a **helyreállítási készletet**. A beállítás nélküle nem fejeződik be.
4. Adjon hozzá egy külön jóváhagyó kulcsot egy másik eszközön, hogy a jóváhagyások akkor is működjenek, ha az egyik eszköz elvész.
5. Csatlakoztassa a CLI-t:

```bash
rdc vault enable
```

A parancs egy linket és egy párosítókódot ír ki. Nyissa meg a linket egy ugyanazon fiókba bejelentkezett böngészőben, erősítse meg a kódot, és oldja fel a tárat. A részletek a [Regisztrálás és szinkronizálás](/hu/docs/config-storage-sync) oldalon találhatók.

## Feloldókulcsok és jóváhagyó kulcsok

Alapértelmezés szerint egy passkey mindkét feladatot ellátja, ha képes feloldani. Egy tag vagy az egész szervezet megkövetelhet külön jóváhagyó kulcsot. A passkey-kompatibilitásról és a helyreállítási készletről a [Kulcsok és helyreállítás](/hu/docs/config-storage-keys) oldal szól.

## Jóváhagyások

A veszélyes parancs adatot módosít vagy töröl egy gépen vagy adattárban.

- **Biztonságos mód (alapértelmezett).** Minden veszélyes parancs a jóváhagyó kulcs egy érintését kéri, amely az adott parancsra egyszer érvényes.
- **Veszélyes engedélyezés.** Alapértelmezés szerint ki van kapcsolva. Egy tulajdonos vagy adminisztrátor engedélyezi a szervezet számára, majd egy tag 15 perctől 8 óráig bekapcsolja. Amíg le nem jár, egy sáv jelzi.
- **Nem terjed ki rá.** A grand adattárak és a teljes adattárak törlése a Veszélyes engedélyezés bekapcsolt állapotában is kérdez, és a Veszélyes engedélyezés nem terjed ki az AI által javasolt parancsokra. Az AI egyes lépések előtt megkérdezi a tagot, más lépések pedig kérdés nélkül is futhatnak.

## Konfigurációk csapatonként

Egy szervezeti beállítás határozza meg, hány konfigurációja lehet egy csapatnak. Ezt egy tulajdonos vagy adminisztrátor a Széf oldalon módosíthatja, a személyazonossága megerősítése után.

| Beállítás | Viselkedés |
|---|---|
| **Egy** (alapértelmezett) | Minden csapatnak egyetlen konfigurációja van. |
| **Több** | Egy csapatnak egynél több is lehet. |

- Azok a szervezetek, amelyeknél egy csapatnak már több konfigurációja volt, **Több** beállítással indulnak. Az **Egy** beállításra való visszaváltás nem lehetséges, amíg bármely csapatnak egynél több van.
- A csapat első konfigurációja az **alapértelmezett**, és ezt nyitja meg a konzol. Az alapértelmezett törlése a csapat legrégebbi megmaradt konfigurációját lépteti elő.
- **Egy** beállítás mellett az `rdc vault enable` egy már konfigurációval rendelkező csapatnál felajánlja a csatlakozást. Terminál nélkül a konfiguráció azonosítóját megnevező hibával lép ki. A csatlakozáshoz futtassa újra a `--config-id <id>` kapcsolóval.

## A konfigurációk elnevezése

Egy konfigurációnak lehet neve, például `prod-eu`. A nevet feltöltés előtt a böngésző vagy a CLI titkosítja, így a kiszolgáló csak titkosított adatot tárol, és sosem olvassa. A nevek egy csapaton belül egyediek, a kis- és nagybetűk, valamint a felesleges szóközök figyelembevétele nélkül, hosszuk pedig 1–64 karakter. A név nélküli konfiguráció a rövid azonosítóját mutatja.

```bash
rdc vault enable --name prod-eu
```

- **Létező név.** A CLI kérdés nélkül csatlakozik a csapat ilyen nevű konfigurációjához.
- **Új név.** A CLI létrehoz egy ilyen nevű konfigurációt.
- **Foglalt név.** A parancs kilép, és megnevezi a meglévő konfiguráció azonosítóját. Válasszon másik nevet, vagy a csatlakozáshoz adja meg a `--config-id <id>` kapcsolót.
- **Alapértelmezés.** `--name` nélkül a CLI a helyi konfiguráció nevét használja.

A portálon az **Elnevezés** egy névtelen konfigurációnak ad nevet, az átnevezés pedig megváltoztatja. A kulcscsere minden nevet újratitkosít.

## Más tagok módosításai

Ha egy másik tag feltölt, a portál öt percen belül, fókuszba kerüléskor pedig azonnal értesül az új verzióról, és minden olvasó látja, ki írta.

- **Felugró értesítés.** A feloldott portál magától betölti az újabb verziót, és értesítést mutat, például `v43 by <name>, 2 min ago: machines/x changed`, az első két módosított útvonallal és a többi számával. A felhasználó saját, másik számítógépen vagy a CLI-vel végzett módosítása `v43 by you, outside this tab` formában jelenik meg. Ha a név nem ismert, az `a member of the organization` szöveg látható.
- **Zárolva.** A zárolt portál nem tölt be semmit, és verziónként egyszer a `Config changed (v43 by <name>). Unlock to load.` üzenetet mutatja, saját módosítás esetén is ugyanezekkel a szavakkal.
- **Egyesítés a szerkesztőben.** A konfigurációszerkesztő sosem írja felül a mentetlen módosításokat. Sávban jelzi, hogy van újabb verzió, és mentéskor egyesíti a kettőt: a különböző mezők szerkesztései összeadódnak, a mindkét oldalon módosított mezőt pedig felsorolja, hogy soronként megtarthassa a saját szerkesztését, vagy átvehesse a másik verziót. A mentés addig le van tiltva, amíg minden sorban nem választott, és az eredmény át nem megy a sémaellenőrzésen.
- **CLI.** Az `rdc vault status` a gyorsítótárazott és a kiszolgálón lévő verziót mutatja, azzal, hogy ki és mikor írta. Offline a `serverVersion: unknown` sort írja ki. Ha egy feltöltés három próbálkozás után is ütközik, megnevezi a kiszolgálón lévő verziót és szerzőjét, és az `rdc vault refresh` parancsra utal.

## Csapatelkülönítés

Alapértelmezés szerint minden csapat konfigurációi egyetlen szervezeti kulcson osztoznak, és a kiszolgáló dönti el, ki melyik csapatét olvashatja. Bekapcsolt csapatelkülönítéssel minden csapatnak saját konfigurációtára és saját kulcsa van, így egy csapat tagja nem birtokol kulcsot egy másik csapat konfigurációihoz.

Egy szervezet átállítása csapatonkénti külön tárra ebben a verzióban nem érhető el. A korábban átállt szervezet megtartja a csapattárait, és visszaállhat.

### Mit látnak a tagok

- **Portál.** A következő feloldás megnyitja a tag csapatainak tárait. Amikor a tag először nyit meg egy tárat, a portál a tár széfkódját kéri, amelyet egy tulajdonos vagy adminisztrátor olvas fel telefonon vagy személyesen.
- **CLI.** A változás utáni első parancs jelzi, hogy a konfiguráció átkerült. Ha az eszköz már hozzáfér a csapat tárához, elég újra futtatni a parancsot. Ellenkező esetben az üzenet megmutatja a futtatandó `rdc vault enable` parancsot.

### Kikapcsolás

Ezt csak tulajdonos teheti meg, a portál `/account/config-storage/isolation` oldalán a **Csapatelkülönítés kikapcsolása** gombbal. A böngésző minden mentett verziót visszavisz a szervezet tárába, és törli a csapattárakat. A tulajdonos először beírja minden olyan tag kódját, akinek csak csapattára volt. Az oldal ezután megmutatja azt a hivatkozást, amellyel ezek a tagok megnyithatják a szervezet tárát.

A csapatkonfigurációk az átvitel befejezéséig csak olvashatók. Ha a lap bezárul, nyissa meg újra az oldalt: a hátralévő csapatokkal folytatja.

### Amit nem véd

- **Korábbi másolatok.** Aki a változtatás előtt birtokolta a szervezeti kulcsot, továbbra is meg tudja nyitni az előtte készült másolatokat, például egy offline gyorsítótárat vagy biztonsági mentést. Az elkülönítés azt védi, amit ezután írnak.
- **A szervezeti szintű konfiguráció.** Ez nincs elkülönítve, ezért olyan titok, amelyet valamelyik csapat nem láthat, nem való bele.
- **Tulajdonosok és adminisztrátorok.** Minden csapattárat meg tudnak nyitni.
- **Ellenséges kiszolgáló.** Ez szolgálja ki a portál kódját, így elolvashatná, amit a böngésző visszafejt.

A változtatás után [cserélje le a szervezeti kulcsot](/hu/docs/config-storage-keys#change-the-organization-key), hogy a volt tagok régi kulcsa már ne nyissa meg a szervezeti szintű konfigurációt.

## Még nem érhető el

- Másik alapértelmezett konfiguráció választása a portálon.
- Egy szervezet átállítása csapatonként egy konfigurációtárra.

## Kapcsolódó oldalak

- [Kulcsok és helyreállítás](/hu/docs/config-storage-keys): passkey-k, helyreállítási készlet, tagok és kulcscsere
- [Regisztrálás és szinkronizálás](/hu/docs/config-storage-sync): grafikus felület nélküli regisztráció, offline olvasás, verziók
- [Biztonság](/hu/docs/config-storage-security): védelem, korlátok és hibaelhárítás
- [Biztonsági modell](/hu/docs/security-model): ki mit láthat
- [Webkonzol](/hu/docs/web-console): feloldás a böngészőben
