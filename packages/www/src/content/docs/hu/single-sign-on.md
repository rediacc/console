---
title: Egyszeri bejelentkezés és összekapcsolt fiókok
description: "Bejelentkezés Google-, GitHub-, Microsoft- vagy GitLab-fiókkal, a szervezet saját OpenID Connect-szolgáltatóján keresztül, illetve saját üzemeltetésű kiszolgálón SAML vagy LDAP használatával. Szó esik az összekapcsolt fiókokról és a munkamenetek egy szervezethez kötéséről is."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: hu
sourceHash: "df304669e9657c77"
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
- Ha a portál munkaterület-menüjében másik szervezetet választ, a célszervezethez kötött új munkamenet nyílik, a régi pedig lezárul. A közösségi fiókkal indított munkamenet ugyanígy vált. Egy szervezet egyszeri bejelentkezéséből (SSO) származó munkamenetből nem lehet váltani, a saját bejelentkezést megkövetelő szervezet pedig 403 `SSO_REQUIRED` választ ad a bejelentkezési URL-jével.
- A kiszolgáló által visszavont munkamenet 401 `SESSION_REBIND` választ ad. A kötés bevezetése előtt létrehozott munkameneteknél még egyszer be kell jelentkezni.

A CLI ezeket a válaszokat érthető üzenetekké alakítja. Ilyen üzenet után jelentkezzen be újra az `rdc auth login` paranccsal vagy az üzenetben lévő bejelentkezési URL-en, majd ismételje meg a parancsot.

## Egy szervezet egyszeri bejelentkezése

A Rediacc felhőben egy szervezet a saját OpenID Connect-szolgáltatóján keresztül jelentkeztetheti be a munkatársait. Az egyszeri bejelentkezés a Professional csomagtól felfelé része a csomagoknak.

1. Egy tulajdonos vagy adminisztrátor megnyitja a portálon az **Egyszeri bejelentkezés** oldalt, és megadja a szolgáltató kibocsátóját, ügyfélazonosítóját és ügyféltitkát.
2. Az ugyanezen az oldalon lévő bejelentkezési URL neve határozza meg a címet, ahol a felhasználók bejelentkeznek: `/account/login/<name>`.

Az oldal a szervezet domainjeit is ellenőrzi egy TXT-rekorddal. A SCIM a Business csomagtól felfelé érhető el, és lehetővé teszi, hogy az identitásszolgáltató tagokat vegyen fel és távolítson el. A tokenjei az API-n keresztül hozhatók létre, mert a portálon még nincs hozzájuk oldal.

## SAML és LDAP saját üzemeltetésű kiszolgálón

A [saját üzemeltetésű kiszolgáló](/hu/docs/on-premise) a vállalat saját SAML-szolgáltatóján vagy LDAP-címtárán keresztül is be tudja jelentkeztetni a felhasználókat. A Rediacc felhő egyiket sem kínálja, a saját üzemeltetésű kiszolgáló pedig nem kínál közösségi bejelentkezést. Az egyszeri bejelentkezés a Professional csomagtól felfelé része a csomagoknak.

A kiszolgáló mindkettő beállításait a környezeti változóiból olvassa ki. Ha a kötelező változóknak csak egy része van megadva, a kiszolgáló nem indul el, és a napló megnevezi, mi hiányzik. Az `rdc server install` által létrehozott compose fájl nem adja tovább ezeket a változókat, ezért minden használt változót fel kell venni a `web` szolgáltatás `environment` listájába.

A **SAML** használatához a `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` és `PUBLIC_SITE_URL` változó szükséges. A bejelentkezési oldalon ekkor megjelenik egy gomb, amely a szolgáltatóhoz vezet. A szolgáltatónál a következő értékeket kell beállítani:

| Beállítás a szolgáltatónál | Érték |
|---|---|
| Entitásazonosító (audience) | `https://<server>/account/api/v1/auth/saml` |
| A válasz címe (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Aláírás | Az assertion is alá van írva, nem csak a válasz |
| Name ID | Állandó (persistent). Az e-mail-cím vagy az átmeneti azonosító elutasításra kerül. |
| Attribútum | Az e-mail-cím, `email` vagy `mail` néven |

Az **LDAP** használatához az `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` és `LDAP_BASE_DN` változó szükséges. A kapcsolat mindig titkosított: `ldaps://`, vagy `ldap://` az `LDAP_START_TLS=true` beállítással. Az `LDAP_CA_CERT` egy saját hitelesítésszolgáltatót ad meg, az `LDAP_USER_FILTER` pedig a keresési szűrőt cseréli le. A szűrőnek tartalmaznia kell a `{username}` helyőrzőt, különben a kiszolgáló nem indul el. A bejelentkezés egy kérés: `POST /account/api/v1/auth/ldap/login` a `username` és a `password` mezővel. A bejelentkezési oldalon nincs hozzá űrlap.

A szabályok mindkettőnél azonosak:

- Csak a kiszolgáló szervezetének tagjai jelentkezhetnek be, ezért az új személyt előbb meg kell hívni.
- Az első bejelentkezés a szolgáltatótól vagy a címtárból származó e-mail-címet egy taghoz rendeli. A felhasználóknak nem szabad tudniuk ott maguknak módosítani ezt a címet.
- A későbbi bejelentkezések az állandó azonosítón alapulnak, így egy új név vagy e-mail-cím semmit sem változtat.
- A munkamenet 12 órával a bejelentkezés után ér véget, és érvényes [a hitelesítő adatok zárolása](/hu/docs/single-sign-on#the-credential-lock).

## Az identitások egyetlen kiszolgálóhoz tartoznak

A saját üzemeltetésű kiszolgáló az első SAML- vagy LDAP-bejelentkezéskor azonosítót ad magának, és minden ott összekapcsolt identitás hordozza azt. A Rediacc felhőből származó identitás soha senkit nem jelentkeztet be saját üzemeltetésű kiszolgálón, és fordítva sem, még akkor sem, ha mindkettő ugyanazt az identitásszolgáltatót használja. Aki mindkettőt használja, két külön fiókkal rendelkezik.
