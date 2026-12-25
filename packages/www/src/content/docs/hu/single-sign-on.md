---
title: Egyszeri bejelentkezés és összekapcsolt fiókok
description: Bejelentkezés Google-, GitHub-, Microsoft- vagy GitLab-fiókkal, ezek összekapcsolása egyetlen Rediacc-fiókkal, és a munkamenetek egy szervezethez kötése.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: hu
sourceHash: "8e3fac202dd4dc98"
---

# Egyszeri bejelentkezés és összekapcsolt fiókok

A közösségi bejelentkezéssel a portál egy meglévő Google-, GitHub-, Microsoft- vagy GitLab-fiókkal érhető el. Minden csomag tartalmazza. Egy szolgáltató csak akkor jelenik meg a bejelentkezési oldalon, ha a kiszolgálón be van állítva.

## Közösségi bejelentkezés

1. A bejelentkezési oldalon válassza a **Folytatás ezzel:** gombot a kívánt szolgáltatónál.
2. A szolgáltató hozzájárulást kér, majd visszairányít a Rediacchoz.
3. A **/account/sso/continue** címen lévő rövid megerősítő oldal fejezi be a bejelentkezést.

Minden szolgáltatónak igazolnia kell az e-mail-címet, és azt a szolgáltatói fiókot, amely erre nem képes, a rendszer elutasítja:

- **Google.** Az e-mail-címnek ellenőrzöttnek kell lennie.
- **GitHub.** A fiókhoz ellenőrzött elsődleges e-mail-cím kell, és legalább 7 naposnak kell lennie.
- **Microsoft.** A személyes és a munkahelyi fiókok is elfogadottak. A rendszer a fiókot a bérlő- és objektumazonosítója alapján ismeri fel, ezért ugyanaz a személy két bérlőben két fióknak számít.
- **GitLab.** Az e-mail-címet meg kell erősíteni a gitlab.com oldalon.

A rendszer a fiókot a szolgáltató állandó azonosítója alapján ismeri fel, soha nem az e-mail-címe alapján, ezért az e-mail-cím módosítása a szolgáltatónál nem változtatja meg, melyik Rediacc-fiók nyílik meg vele.

## Összekapcsolás meglévő fiókkal

Ha a szolgáltatótól kapott e-mail-cím egyezik egy meglévő Rediacc-fiókéval, semmi nem kapcsolódik össze automatikusan. Az összekapcsolás csak az alábbiak egyike után jön létre:

- A böngészőben már van az adott fiókhoz tartozó munkamenet.
- Beírja a fiók e-mail-címére küldött 6 számjegyű kódot.

Ha az e-mail-címhez nem tartozik fiók, ott, ahol a regisztráció nyitott, létrejön egy, és az e-mail-cím igazoltnak minősül. [Lezárt országból](/hu/docs/installation#closed-countries) nem jön létre fiók. Azokban az országokban, ahol a fiók csak munkához használható, a közösségi bejelentkezés nem hoz létre fiókot: az első regisztrációhoz egy e-mail-cím és a munkahelyi használat megerősítése szükséges. Céges módban működő példányon a regisztráció zárt, és a közösségi bejelentkezés kikapcsolva marad, amíg a tulajdonos be nem kapcsolja.

A **Beállítások** oldal felsorolja az összekapcsolt fiókokat. A leválasztás lezár minden munkamenetet, amely az adott szolgáltatón keresztül jelentkezett be. Az egyetlen megmaradt belépési mód nem választható le, ezért előbb jelszót vagy másik szolgáltatót kell beállítani.

## A hitelesítő adatok zárolása

A közösségi fiókkal indított munkamenet nem hitelesítő adatokkal indított munkamenet. A rendszer 403 `LOCAL_FACTOR_REQUIRED` válasszal elutasítja a jelszó módosítására, passkey regisztrálására, a kétlépcsős hitelesítés beállítására vagy kikapcsolására, az e-mail-cím megváltoztatására, a helyreállítási adatok kezelésére és egy fiók leválasztására irányuló kérést, amíg a munkamenet helyi tényezőt nem igazol. Ugyanazon a munkameneten egy friss hitelesítő kód vagy passkey-ellenőrzés 10 percre feloldja a zárolást. A bejelentkező link és a jelszó ehhez nem elég, és egy másik munkamenet igazolása sem ad hozzáférést.

A közösségi munkamenetek a bejelentkezés után 12 órával is lejárnak, függetlenül az aktivitástól.

## Szervezethez kötött munkamenetek

Minden munkamenet egy szervezethez tartozik, amelyet a bejelentkezéskor választanak ki. Ha több szervezet van, és a bejelentkezés egyiket sem nevezi meg, a munkamenet a legutóbb használthoz kötődik.

- Egy másik szervezetet megnevező kérés 403 `ORG_SESSION_MISMATCH` választ kap, a portál pedig zárol minden feloldott konfigurációtárat.
- Ha a portál munkaterület-menüjében másik szervezetet választ, a célszervezethez kötött új munkamenet nyílik, a régi pedig lezárul. Közösségi munkamenetből nem lehet váltani, a saját bejelentkezést megkövetelő szervezet pedig 403 `SSO_REQUIRED` választ ad a bejelentkezési URL-jével.
- A kiszolgáló által visszavont munkamenet 401 `SESSION_REBIND` választ ad. A kötés bevezetése előtt létrehozott munkameneteknél még egyszer be kell jelentkezni.

A CLI ezeket a válaszokat érthető üzenetekké alakítja. Ilyen üzenet után jelentkezzen be újra az `rdc auth login` paranccsal vagy az üzenetben lévő bejelentkezési URL-en, majd ismételje meg a parancsot.
