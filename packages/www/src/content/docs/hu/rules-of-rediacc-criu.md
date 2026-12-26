---
title: "Az élő átköltöztetés szabályai"
description: "Mit tesz az rdc ebben a verzióban a --checkpoint és a --skip-checkpoint kapcsolóval, és mire volt szüksége eddig a --checkpoint kapcsolónak."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: hu
sourceHash: "9bf150bef905c00f"
---

# Az élő átköltöztetés szabályai

> A `--checkpoint` kapcsolót ez a verzió nem fogadja el. Az alkalmazás a saját lemezéről indul. Ez az oldal azt írja le, ami egy későbbi verzióban visszatérhet.

| Parancs | Hatás |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo up <repo> --skip-checkpoint` | Ebben a verzióban nincs hatása: az alkalmazás mindig a saját lemezéről indul. |

## Egy későbbi verzióban

A kapcsoló egy későbbi verzióban visszatérhet. Eddig a következőkre volt szüksége.

Az ellenőrzőpont és visszaállítás (CRIU) elmenti a futó konténerek memóriaállapotát, így ott folytatják, ahol abbahagyták, ugyanazon a gépen vagy egy másikon. Konténerenként kell külön bekapcsolni, és az alkalmazásoknak el kell viselniük a visszaállítás okozta kapcsolatbontásokat.

### Bekapcsolás címkével

Adja hozzá a `rediacc.checkpoint=true` címkét minden olyan konténerhez, amelynek a folyamatállapotát meg kell tartani. A címke nélküli konténerek, például az adatbázisok és gyorsítótárak, tiszta lappal indulnak, és saját mechanizmusaikkal állnak helyre (előreíró napló vagy csak hozzáfűzhető fájl). A CRIU-t az `rdc machine setup` telepíti.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ne állítson be kézzel capabilityket a CRIU-hoz. A `renet compose` hozzáadja a címkézett konténerhez szükséges minimumot: néhány további capabilityt, az AppArmor-korlátozás nélküli futást és a gazdagép felhasználói névterét. A címke nélküli konténerek megtartják a szigorúbb alapbeállítást. A Docker alapértelmezett seccomp-profilja érvényben marad.

### Ellenőrzőpontos folyamatok

A `repo up` automatikusan visszaállítja az ellenőrzőpont adatait, ha vannak ilyenek. A memóriakép csak akkor kerül vissza, ha az elkészítése óta semmi sem futott a lemezen. Egyébként az alkalmazás a saját lemezéről indul, és az rdc ezt jelzi. A visszaállítás a compose `depends_on` sorrendjét követi: előbb az adatbázisok indulnak el, és ha már rendben működnek, visszaállnak a címkézett alkalmazáskonténerek.

A visszaállított folyamatok a szülő címei helyett a fork saját szolgáltatásait érik el, így a fork adatait használják, soha nem a szülőét.

### Írjon olyan alkalmazást, amely túléli a visszaállítást

- **Visszaállítás után a TCP-kapcsolatok már nem élnek.** Egyetlen támogatott folyamat sem őrzi meg a felépített kapcsolatokat, ezért minden tartós kapcsolatnak (adatbázis-kapcsolatkészletek, websocketek, üzenetsorok) kezelnie kell az `ECONNRESET` hibát, és újra kell csatlakoznia.
- Használjon olyan kapcsolatkészlet-könyvtárakat, amelyek automatikusan újracsatlakoznak.
- Építsen be biztonsági hálót a könyvtárak belsejéből érkező, elavult socket okozta hibákra, például `uncaughtException` kezelőt Node.js-ben.
- Ne módosítsa az újraindítási szabályokat. Ezeket a rendszer automatikusan kezeli.
- A többi szolgáltatáshoz a szolgáltatás nevével csatlakozzon, ne Docker DNS-nevekkel.

A [heartbeat sablon](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) referencia-megvalósítás.

### Az ellenőrzőpont és a visszaállítás korlátai

Az ellenőrzőpontokra ezek a korlátok érvényesek:

- **Kernel.** Linux 6.1 vagy újabb mindkét gépen.
- **Gazdagép-hálózat.** Az egyéni hálózati beállítású konténerekről nem készíthető ellenőrzőpont.
- **Memória.** Az ellenőrzőpont akkora, mint a folyamat rezidens memóriája. A 4 GB-ot gyorsítótárazó folyamat 4 GB-os ellenőrzőpontot hoz létre.
- **Élő fork ugyanazon a gépen.** Az `rdc repo fork <name> --tag <tag> --checkpoint`, majd az `rdc repo up` a szülő futása közben is működik. A visszaállított folyamatok a szülő címeiről a fork saját címeire irányulnak át, és egy visszaállított TCP-kapcsolat első újrahasználata még mindig sikertelen.

## Kapcsolódó oldalak

- [A Rediacc szabályai](/hu/docs/rules-of-rediacc)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Adattárak](/hu/docs/repositories)
- [Élő átköltöztetés (oktatóanyag)](/hu/docs/tutorial-live-migration)
