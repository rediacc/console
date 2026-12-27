---
title: "A Hub üzemeltetése"
description: "Figyelje a Hub környezeteit az irányítópulttal és az auditnaplóval, és takarítsa el az elhagyott felhasználói adatokat."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: hu
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# A Hub üzemeltetése

Ez az oldal a már futó Hub napi feladatait ismerteti: az irányítópultot, az auditnaplót és az elhagyott felhasználói adatok takarítását. A telepítést a [Hub](/hu/docs/hub) oldal írja le.

## Irányítópult

Minden felhasználónak saját irányítópultja van a Hub domainjén a `/_hub/dashboard` címen. Megmutatja a futó környezeteket az állapotukkal és sablonjukkal, az egyes útvonalak egykattintásos linkjeit, a tétlenségi időzítőket, valamint felhasználónként a lemezhasználatot és a konténerek és lemezképek számát. A statisztikák körülbelül 30 másodpercenként frissülnek.

## Auditnapló

A felhasználónkénti démonon a felhasználó által kezdeményezett minden konténer- vagy lemezkép-esemény (create, start, stop, destroy, kill, pull, push) egy-egy JSON-sorként bekerül a `/var/log/rediacc/hub/<user>.log` fájlba:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

A napló akkor is folytatódik, amikor egy konténert eltávolítanak, és újat hoznak létre. A méretét a `logrotate` eszközzel korlátozza:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Elhagyott adatok takarítása

A hosszan futó gazdagépeken felgyűlnek a felhasználónkénti adatgyökerek. Tekintse meg előnézetben, majd távolítsa el azokat, amelyek démonja már nincs meg, és régebbiek a küszöbértéknél (alapértelmezés szerint 30 nap). A bennük lévő lemezképek is törlődnek:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

A napi futtatáshoz ütemezze a második parancsot a gazdagép ütemezőjével, például a cronnal. A `--max-age` órákat, napokat vagy heteket fogad el, például `12h`, `30d` vagy `2w`, de `0` értéket nem.

## Egy felhasználó környezetének leállítása

Az [irányítópulton](#dashboard) minden környezetnél van egy **Stop** gomb. A felhasználók a sajátjukat állítják le. A rendszergazda minden környezetet lát, és bármelyiket leállíthatja. A leállítás befejezi a futó folyamatokat. A munkaterület és a kezdőkönyvtár (home) megmarad, kivéve [ideiglenes módban](/hu/docs/hub-configuration#ephemeral-mode).

Rendszergazdák kijelöléséhez adja meg a felhasználónevüket vesszővel elválasztva a `hub/.env` fájl `HUB_ADMIN_USERS` változójában, majd indítsa újra a Hubot a gépen:

```bash
sudo systemctl restart rediacc-hub
```

Az újraindítás nem állítja le a környezeteket, és a felhasználók bejelentkezve maradnak.

A root a Hub gépén is dolgozhat, bejelentkezés nélkül. Ha a Hub nem a 7112-es porton figyel, adja hozzá a `--port <port>` kapcsolót:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Egy felhasználó eltávolítása a szolgáltatónál a következő bejelentkezéskor lép érvénybe. A `signout` azonnal megszünteti a hozzáférést és bezárja a nyitott terminálokat, de a környezet tovább fut a `stop` parancsig vagy a tétlenségi időkorlát lejártáig. A leállítás előtt jelentkeztesse ki a felhasználót, mert a bejelentkezett felhasználó következő kérése újra elindítja a környezetet.

A `HUB_ADMIN_USERS`, a három parancs, valamint a napokban vagy hetekben megadott `--max-age` a 4.0.1-nél újabb Rediacc-ügynököt igényel. Az ügynököt az `rdc machine setup <machine>` frissíti.

## Kapcsolódó oldalak

- [Hub](/hu/docs/hub)
- [A Hub konfigurálása](/hu/docs/hub-configuration)
- [Hub OAuth](/hu/docs/hub-oauth)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
