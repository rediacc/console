---
title: Ügynöki műveletek
description: Megállapítások, a csapatfelügyelő, az automatizált csevegések, a stackcímkék és a visszajelzés küldése a Rediacc webportálján.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: hu
sourceHash: "65ce84b8bfcd76de"
---

Az ügynöki műveletek a csapat gépein jelentkező problémákat olyan feladatokká alakítják, amelyeket a csapat lát és kezelni tud. Minden probléma, amelyet az ellenőrzések találnak, például egy leállt konténer vagy egy késésben lévő biztonsági mentés, egy közös csevegést nyit. A biztonsági közlemény ehelyett ügyet nyit, és annak csevegése akkor indul, amikor egy tag a **Javítás AI-val** lehetőséget választja. A problémákat kereső ellenőrzések determinisztikusak, és nem hívnak meg modellt. Modell csak egy személy kattintása után fut.

## Megállapítások

Minden probléma egy megállapítás, amelynek van forrása (közlemény, állapot, mentés, forenzika vagy visszajelzés), kódja, súlyossága (info, warning, error vagy critical) és tárgya. A megállapítás lehet nyitott, javítás alatt álló, javított, elhalasztott vagy elvetett. Ha a probléma megszűnik, a csevegése megoldottként jelölődik meg, és megmarad.

Minden kód egy javítási osztályhoz tartozik, amely korlátozza az ügynök önállóságát:

- **Automatikusan biztonságos.** Alacsony kockázatú javítások, például egy konténer újraindítása vagy a nem használt lemezképek törlése. Akkor futnak, ha egy csapattag jelen van, illetve egy [felügyelet nélküli időablakban](/hu/docs/agentic-operations-unattended).
- **Automatikus, mentéssel.** Csak sikeres pillanatkép után fut le, és csak azután, hogy valaki válaszolt a kérdéskártyára.
- **Csak az üzemeltető.** A csevegés kiírja a pontos parancsot, de soha nem futtatja.

A közlemények javításai soha nem automatikusak ([Biztonsági közlemények](/hu/docs/security-advisories)).

A kiszolgáló csak kódokat, súlyosságokat, állapotokat és hashelt tárgyakat tárol. Az adattárak nevei, a konténernevek és a naplósorok a titkosított csevegési tartalomban maradnak, és csak feloldott konfigurációval olvashatók. A sikertelen biztonsági mentés okkódként érkezik, a szabad szöveges részleteit a gép titkosítja.

## A csapatfelügyelő bekapcsolása

1. Egy csapatadminisztrátor megnyitja a csapatbeállításokat.
2. Beállítja az ellenőrzések időközét: kikapcsolva (alapértelmezés), 15 perc, 30 perc, 1 óra vagy 4 óra.

Az ellenőrzések annak a csapattagnak a böngészőjében futnak, akinél a konzol meg van nyitva és fel van oldva. Ilyen tag nélkül semmi nem fut. 1 órás időközzel a 09:10-kor leállt konténer legkésőbb 10:10-re csevegést nyit. Egyszerre csak egy feloldott munkamenet futtat ellenőrzéseket.

## Automatizált csevegések

Minden új vagy megváltozott nyitott megállapítás egy csevegést nyit vagy frissít, amely determinisztikus szöveggel kezdődik, például a konténerrel, a kilépési kóddal és az utolsó naplósorokkal. Az automatizált csevegéseket a csapat közösen látja, és a csevegési előzmények **Automatizált** szakaszában jelennek meg, a Rögzítve szakasz fölött.

A válasz az a hozzájáruló kattintás, amely elindítja a modellt a használatban lévő AI-szolgáltatónál. Automatikusan biztonságos javításnál a **Javítás** az egész csapat számára javítás alatt állóként jelöli a megállapítást, és megnyitja a csevegését. Az asszisztens egyes lépések előtt megkérdezi a tagot, más lépések pedig kérdés nélkül is futhatnak ([Asszisztenscsevegés](/hu/docs/ai-console#assistant-chat)).

## Stackcímkék

A stackcímkék megnevezik az adattárban futó összetevőket, például nginx, postgres vagy php. Ezek alapján jutnak a biztonsági riasztások a megfelelő csapathoz. Titkosítatlanul tárolódnak, és egy rögzített összetevőlistából származnak.

1. Válassza ki a **Címkék javaslata** lehetőséget egy adattáron. Egy rövid ügynöki beszélgetés beolvassa a compose-fájlokat, a lemezképeket és a futó folyamatokat. Egy címkéhez bizonyíték kell: futó folyamat, lemezképréteg vagy telepített csomag, és mindegyik címke ebből egy sort tartalmaz.
2. Hagyja jóvá, szerkessze vagy utasítsa el az egyes címkéket. Addig semmi nem mentődik.
3. Vagy az összetevőket kézzel is hozzáadhatja és eltávolíthatja a listából, az ügynök nélkül.

## Visszajelzés küldése

A **Visszajelzés küldése** az üzenetmező plusz menüjében található. A végrehajtó összeomlása, egy sikertelen forduló vagy egy oldalhiba után a csevegés egy kártyát is megjelenít, amely ezt kínálja fel. A kártyára kattintásig nem történik modellhívás. Az ügynök feltesz néhány kérdést, majd elkészíti a jelentés vázlatát, amelyből eltávolítja az érzékeny részleteket. Semmi nem kerül elküldésre, amíg a vázlatot jóvá nem hagyja.

A csevegősáv alatt egy sor olvasható: „A Rediacc mesterséges intelligenciát használ, és hibázhat.” Ez a sor erre az oldalra mutat.

## Kapcsolódó oldalak

- [Felügyelet nélküli időablak és gépkulcs](/hu/docs/agentic-operations-unattended)
- [Biztonsági közlemények](/hu/docs/security-advisories)
- [AI a webportálon](/hu/docs/ai-console)
