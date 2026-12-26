---
title: Fiókbiztonság és API
description: Bejelentkezési módok, API-tokenek, munkamenetek, a jogosultsági modell és a CLI hitelesítése.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: hu
sourceHash: "a28aac8898e51ee2"
---

# Fiókbiztonság és API

A Rediacc a portálon a személyeket, API-tokeneken keresztül a szkripteket és az ügynököket, az eszközkódos folyamattal pedig a CLI-t hitelesíti. Három jogosultsági réteg dönti el, hogy melyikük mit tehet.

## Bejelentkezési módok

![Hitelesítési folyamat](/img/account-auth-flow.svg)

- **Jelszó.** E-mail-cím és jelszó.
- **Bejelentkező link.** Jelszó nélküli link e-mailben, 15 percig érvényes.
- **Kétlépcsős hitelesítés.** Hitelesítő alkalmazás (TOTP) tartalék kódokkal. Bekapcsolt 2FA mellett a bejelentkezéshez a jelszó vagy a bejelentkező link, valamint egy 6 számjegyű kód kell.
- **Összekapcsolt fiókok.** A **Beállítások** alatt összekapcsolt Google-, GitHub-, Microsoft- vagy GitLab-fiókkal jelszó nélkül lehet bejelentkezni. Az így indított munkamenetnek helyi tényezővel, például hitelesítő kóddal kell igazolnia magát, mielőtt hitelesítő adatokat módosít. Lásd: [Egyszeri bejelentkezés és összekapcsolt fiókok](/hu/docs/single-sign-on).

A profilt, a jelszót és a 2FA-t itt kezelheti: [Tevékenység, munkamenetek és beállítások](/hu/docs/account-security-activity).

A kétlépcsős hitelesítés beállításakor megjelennek a tartalék kódok. Az **Elmentettem a kódjaimat** gomb rögzíti, hogy eltette őket. Ugyanezt később a fiókbeállítások **Tartalék kódok megerősítése** gombjával is megteheti. Ha új kódokat készít, a megerősítés törlődik, és ezzel együtt változik a biztonsági ellenőrzőlista „A tartalék kódok el vannak mentve” sora is. A szervezet tulajdonosai és adminisztrátorai a tagok kétlépcsős hitelesítésének állapotát a [Szervezeti biztonság](/hu/docs/organization-security) oldalon látják.

## API-tokenek

Az API-tokenek a gépek közötti műveleteket hitelesítik, például a licencaktiválást és az állapot lekérdezését.

![Az API-token életciklusa](/img/account-api-token-lifecycle.svg)

1. Nyissa meg a portálon a **Tokenek** oldalt, és válassza a **+ Token létrehozása** gombot.
2. Válassza ki a hatóköröket és igény szerint egy csapatot.
3. Másolja ki a tokent. Az értéke csak egyszer jelenik meg.

A token az első kérésének IP-címéhez kötődik, egyetlen csapatra korlátozható, és a rendszer visszavonja, amikor a létrehozója elhagyja a szervezetet.

### Ha megváltozik az IP-cím

A rendszer a tokent a sajátjától eltérő bármely címről elutasítja, például miután az internetszolgáltató új címet ad.

- **Interaktív terminál bekapcsolt 2FA-val.** A CLI bekéri a 6 számjegyű kódot, átviszi a tokent az új címre, és megismétli a parancsot. Az átvitelhez tartalék kód nem használható.
- **Szkriptek és CI.** A parancs hibával leáll, és két javítási módot nevez meg: futtasson le egyszer bármilyen `rdc` parancsot interaktív terminálban, például ezt: `rdc auth status`, és írja be a kódot, vagy futtassa az `rdc auth login` parancsot.
- **Kikapcsolt 2FA.** A token nem vihető át. Az `rdc auth login` újat ad ki.
- **Hibás kódok.** 15 percen belül 5 hibás kód zárolja az átvitelt: először 5 percre, majd minden alkalommal kétszer annyi időre, legfeljebb 1 órára. 4 zárolás után a token a következő `rdc auth login` parancsig nem vihető át.

Minden átvitel megjelenik a portál tevékenységnaplójában a régi és az új címmel.

## Bejelentkezés a CLI-ben

```bash
rdc auth login
```

A parancs kiír egy kódot és egy címet, például ezt: `/account/authorize`. A kód jóváhagyása a böngészőben befejezi a bejelentkezést, ami grafikus felület nélküli gépeken is működik. Automatizáláshoz adjon át tokent az `rdc auth login --token -` paranccsal, vagy állítsa be a `REDIACC_TOKEN` változót.

A [konfigurációtár](/hu/docs/config-storage) külön jóváhagyást használ, amely a bejelentkezett fiókhoz kötött, és 10 perc után lejár. A [Biztonsági modell](/hu/docs/security-model) elmagyarázza, ki mit láthat.

## Munkamenetek

| Munkamenet | Élettartam | Megújítás |
|---|---|---|
| Hozzáférési | 15 perc | Automatikus, a frissítési munkameneten keresztül |
| Frissítési | 7 nap | Minden használatkor cserélődik |
| Emelt szintű | 10 perc | Újbóli hitelesítést igényel |

Az emelt szintű munkamenetek az érzékeny műveleteket védik: jelszó és e-mail-cím módosítása, 2FA beállítása, a tulajdonjog átadása és a romboló hatású adminisztrátori műveletek.

## Jogosultsági rétegek

![Jogosultsági folyamat](/img/account-permission-flow.svg)

1. **Rendszerszerepkör.** Hozzáférés a rendszeradminisztrációhoz.
2. **Szervezeti szerepkör.** Tulajdonos, adminisztrátor vagy tag.
3. **Csapatszerepkör.** Csapatadminisztrátor vagy tag. A szervezet tulajdonosainál és adminisztrátorainál a csapatellenőrzés kimarad.

A csapat erőforrására irányuló kérésnek minden alkalmazandó rétegen át kell jutnia.

## AI-ügynökök

Az `rdc` minden meghívást a környezeti jelek és a folyamat ősei alapján emberinek vagy ügynökinek minősít. Az ügynökök szűkített jogosultságkészletet kapnak, és minden döntés bekerül a CLI helyi auditnaplójába, egy fájlba azon a gépen, ahol az `rdc` fut. A naplót az `rdc config audit verify` paranccsal ellenőrizheti. A teljes mátrix itt található: [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety).

## Kapcsolódó oldalak

- [Fiókkezelés](/hu/docs/account-management)
- [Tevékenység, munkamenetek és beállítások](/hu/docs/account-security-activity)
- [Egyszeri bejelentkezés és összekapcsolt fiókok](/hu/docs/single-sign-on)
- [Biztonsági modell](/hu/docs/security-model)
- [Kiadási csatornák](/hu/docs/release-channels)
