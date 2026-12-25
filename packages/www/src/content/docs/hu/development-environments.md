---
title: Fejlesztői környezetek másodpercek alatt
description: Forkoljon egy éles adattárat másodpercek alatt elszigetelt, eldobható fejlesztői környezetbe, ugyanazokkal az adatokkal és szolgáltatásokkal.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: hu
sourceHash: "18f994c9e44e7db7"
---

# Fejlesztői környezetek másodpercek alatt

A tesztkörnyezetek a kézi módosítások, az eltérő verziók és az elavult adatok miatt egyre jobban eltérnek az éles rendszertől. A [fork](/hu/docs/repositories) ezt elkerüli: olyan másolat az adattárról, amely a változatlan adatokon osztozik a forrásával, így a környezet másodpercek alatt indul a valódi adatokból és a valódi szolgáltatásdefiníciókból, és amíg el nem tér a forrástól, szinte nem foglal többlet lemezterületet.

> Ez az oldal egy felhasználási példát ír le, nem ügyfélesettanulmányt.

## Mit ad a fork a fejlesztőnek

- **Egyezés az éles rendszerrel.** A fork a forkolás pillanatában a szülő fájljait, adatbázisait és compose-definícióit tartalmazza.
- **Gyorsaság.** A forkolás egy 1 GB-os és egy 100 GB-os adattárnál nagyjából ugyanannyi ideig tart. Az `--up` ugyanabban a lépésben csatol és elindítja a szolgáltatásokat.
- **Elszigetelés.** A forknak saját Docker-démonja és saját privát címei vannak. A benne végzett munka nem érintheti a szülőt.
- **Alacsony költség.** A közös blokkok egyszer tárolódnak, így csak a változások foglalnak helyet.
- **Biztonságos hitelesítő adatok.** Az [adattártitkok](/hu/docs/repositories-secrets) nem másolódnak a forkokba, így a fejlesztői másolat nem léphet fel éles azonosságként külső szolgáltatások felé.

Az adattáron belüli fájlokba írt hitelesítő adatok az adatokkal együtt átmásolódnak. Lásd [Amit a Rediacc nem különít el](/hu/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Környezet létrehozása és eldobása

1. Forkolja az adattárat, és indítsa el:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Olvassa le a proxyútvonalakat a kimenetből, vagy futtassa az `rdc machine status server-1 --containers` parancsot. A forkok útvonalai a szülő aldomainje alatt vannak, például `api-fork-feature-x.my-app.server-1.example.com`.
3. Dolgozzon a forkban. Az `rdc repo diff my-app:feature-x` megmutatja, mely fájlok változtak.
4. Ha végzett, távolítsa el:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Ugyanezek a parancsok szkriptből vagy CI-feladatból is futtathatók, mivel az `rdc` parancssori eszköz. Adja hozzá a `--no-wait` kapcsolót az `--up` mellé, ha a következő lépéshez nem kell, hogy a szolgáltatások készen álljanak.

## A megőrzésre érdemes állapot megtartása

A hasznosnak bizonyuló fork befagyasztható egy elnevezett commitba, és később újra kivehető. Lásd [Git-szerű elágaztatás](/hu/docs/repo-branching).

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [Git-szerű elágaztatás](/hu/docs/repo-branching)
- [rdc repo diff](/hu/docs/repo-diff)
- [Helyreállítás időutazással](/hu/docs/time-travel-recovery)
- [Kockázatmentes frissítések](/hu/docs/risk-free-upgrades)
