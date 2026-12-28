---
title: "Konfigurációtár: regisztrálás és szinkronizálás"
description: "Kösse össze a CLI-t a konfigurációtárral böngésző nélküli kiszolgálón is (gépi titokkal), olvasson offline, és állítson vissza korábbi verziókat."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: hu
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Regisztrálás és szinkronizálás

Az `rdc vault enable` az aktív CLI-konfigurációt a titkosított tárhoz kapcsolja. Az összekapcsolás után a konfiguráció minden parancsnál szinkronizálódik, az olvasás offline is működik, a régi verziók pedig visszaállíthatók.

## A CLI csatlakoztatása

1. Jelentkezzen be az `rdc auth login` paranccsal.
2. Futtassa az `rdc vault enable` parancsot. A CLI kiír egy linket és egy **párosítási kódot**, például: `7KQ2-M9XD-P4RT`.
3. Nyissa meg a linket egy ugyanazzal a fiókkal bejelentkezett böngészőben, és írja be a terminálon látható párosítási kódot.
4. Oldja fel a tárat egy feloldókulccsal.
5. A CLI az eszközkulcsát az operációs rendszer kulcstartójában tárolja, és jelzi a sikert.

A kérés 10 perc után lejár, a Ctrl+C pedig megszakítja. A CLI és a böngésző soha nem kommunikál közvetlenül, ezért ez böngésző nélküli kiszolgálón, WSL-ben Windows alatti böngészővel vagy telefonnal is működik. Ha a linket kicserélték, a párosítási kód nem egyezik, és a rendszer semmit nem ad ki.

Ha a tár üres, a bekapcsolás a helyi konfigurációval tölti fel, majd vissza is olvassa, hogy igazolja a feltöltés és a letöltés működését. Ha a kiszolgálón lévő másolat még üres, például a portálon végzett első beállítás után, a CLI felajánlja, hogy feltölti oda a helyi konfigurációt. Ha a tárban már van tartalom, a bekapcsolás egyezteti vele, és valódi eltérés esetén megszakad, hacsak nem adja meg a `--force` kapcsolót. A `--config-id <id>` meglévő konfigurációhoz csatlakozik.

## Képernyő nélküli gépek

A böngésző nélküli kiszolgáló vagy CI-futtató gépi titokkal regisztrál.

1. Adja ki a titkot a **Gépi titkok** oldalon, amíg a tár fel van oldva. Az `RM1-` kezdetű titok egyszer jelenik meg az azonosítójával együtt, és a portálon kiválasztott csapatra vonatkozik.
2. Hozzon létre egy `config:enroll` hatókörű API-tokent ugyanahhoz a csapathoz. Másik csapat tokenje nem tudja regisztrálni a titkot.
3. Regisztráljon:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

A titok a `REDIACC_MACHINE_SECRET` változóból érkezik, ennek hiányában a szabványos bemenetről, végül rejtett kérdésre, parancssori argumentumként soha. A gépi titok annak a tagnak a nevében jár el, aki kiadta. A visszavonása leállítja az új regisztrációkat és a tokenjeit.

## Offline olvasás és írás

- **Az olvasás offline is működik** egy titkosított gyorsítótárból, és figyelmeztetés nevezi meg a gyorsítótárazott verziót és időt.
- **Az íráshoz szükséges a kiszolgáló**, és hiba esetén nem történik írás. Ha a parancs sikeres volt, a módosítás a kiszolgálón van.
- **A párhuzamos szerkesztéseket** két gépről a rendszer letöltéssel, újrajátszással és feltöltéssel fésüli össze, így az egyidejű, máshol végzett módosítás nem íródik felül.
- **A `remote` blokk nélküli helyi konfiguráció** teljesen offline működik.

## Lepecsételt helyi gyorsítótár

A távoli tárhoz kapcsolt konfiguráció alapértelmezés szerint lepecsételve van a lemezen. A gyorsítótárfájlban minden titok titkosítva tárolódik, egy véletlenszerű kulccsal, amely az operációs rendszer kulcstartójában van (Secret Service, Keychain, DPAPI vagy a Linux kernel kulcstartója). A nyilvános mezők, például a gépek és adattárak nevei olvashatók maradnak, ezért a listázásukhoz nem kell kulcs.

- **A lepecsételés a következő íráskor történik.** A meglévő távoli konfiguráció a következő mentéskor lesz lepecsételve, a gyorsítótár frissítését is beleértve, és a `.bak` másolatát a lepecsételt bájtok írják felül. A helyi konfigurációt a CLI nem pecsételi le így.
- **Választható mesterjelszó.** Az `rdc config master-password set` jelszót ad a kulcstartó kulcsa mellé, a `change` és a `remove` pedig kezeli. A jelszót a parancs bekéri vagy a `--password-file` fájlból olvassa, értéket hordozó kapcsolóból soha.
- **Kikapcsolás.** Az `rdc config seal off` lepecsételetlenül tartja a konfigurációt, az `rdc config seal on` újra lepecsételi, az `rdc config seal status` pedig az állapotot mutatja.
- **Ha a kulcstartó kulcsa elvész**, például egy újraindítás után, amely kiüríti a Linux kernel kulcstartóját, a CLI újra letölti a konfigurációt a tárból, új kulccsal lepecsételi, és egy értesítést ír ki. Offline a listázás továbbra is működik, egy titok olvasása pedig az `rdc vault refresh` futtatását kéri. A tárolt API-token kulcsvesztés után nem olvasható, ezért futtassa az `rdc auth login` parancsot.
- **A `REDIACC_SECRET_STORE=file` kikapcsolja a lepecsételést.** A kulcs olvasható formában lenne a konfiguráció mellett, ezért az írások értesítéssel, lepecsételés nélkül folytatódnak, az `rdc config seal on` pedig hibával leáll.
- **A tár kikapcsolása** az `rdc vault disable` paranccsal vagy a `--local` kapcsolóval feloldja a konfiguráció pecsétjét, és eltávolítja a kulcstartó bejegyzését.

## Mi szinkronizálódik

A konfigurációban minden szinkronizálódik, kivéve ezeket az eszközhöz kötött mezőket: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` és `account.e2ePublicKey`.

## Verziók és visszaállítás

A kiszolgáló minden konfiguráció utolsó 50 verzióját őrzi meg.

```bash
rdc vault versions
rdc vault restore <version>
```

A visszaállítás a régi tartalmat új verzióként teszi közzé a jelenlegi fölött, és minden eszköz a következő letöltésekor megkapja. Az `rdc vault status` a kapcsolatot mutatja, az `rdc vault disable` pedig bontja.

## Kapcsolódó oldalak

- [Konfigurációtár](/hu/docs/config-storage)
- [Kulcsok és helyreállítás](/hu/docs/config-storage-keys)
- [A konfiguráció felépítése](/hu/docs/architecture-config)
