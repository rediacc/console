---
title: "Az élő átköltöztetés szabályai"
description: "Címkézze fel a konténereket az ellenőrzőpont és visszaállítás használatához, és írjon olyan alkalmazásokat, amelyek túlélik a visszaállítást."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: hu
sourceHash: "2ad4f41271fe5115"
---

# Az élő átköltöztetés szabályai

Az ellenőrzőpont és visszaállítás (CRIU) elmenti a futó konténerek memóriaállapotát, így ott folytatják, ahol abbahagyták, ugyanazon a gépen vagy egy másikon. Konténerenként kell külön bekapcsolni, és az alkalmazásoknak el kell viselniük a visszaállítás okozta kapcsolatbontásokat.

## Bekapcsolás címkével

Adja hozzá a `rediacc.checkpoint=true` címkét minden olyan konténerhez, amelynek a folyamatállapotát meg kell tartani. A címke nélküli konténerek, például az adatbázisok és gyorsítótárak, tiszta lappal indulnak, és saját mechanizmusaikkal állnak helyre (előreíró napló vagy csak hozzáfűzhető fájl). A CRIU-t az `rdc machine setup` telepíti.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ne állítson be kézzel capabilityket a CRIU-hoz. A `renet compose` hozzáadja a címkézett konténerhez szükséges minimumot: néhány további capabilityt, az AppArmor-korlátozás nélküli futást és a gazdagép felhasználói névterét. A címke nélküli konténerek megtartják a szigorúbb alapbeállítást. A Docker alapértelmezett seccomp-profilja érvényben marad.

## Ellenőrzőpontos folyamatok

| Parancs | Hatás |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Leállítás előtt elmenti a folyamatállapotot. A következő `repo up` visszaállítja. Ez a fő, azonos gépen belüli folyamat. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Rögzíti a címkézett konténerek memória- és lemezállapotát, és átviszi a kötetet. A visszaállítás a célon történik. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | A futó szülő állapotát forkba klónozza. A fork `repo up` parancsa visszaállítja, miközben a szülő tovább fut. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Az adattárat a folyamatállapotával együtt költözteti át. |
| `rdc repo up <repo> --skip-checkpoint` | Figyelmen kívül hagyja a mentett állapotot, és tiszta lappal indul. |

A `repo up` automatikusan visszaállítja az ellenőrzőpont adatait, ha vannak ilyenek. A visszaállítás a compose `depends_on` sorrendjét követi: előbb az adatbázisok indulnak el, és ha már rendben működnek, visszaállnak a címkézett alkalmazáskonténerek.

A visszaállított folyamatok a szülő címei helyett a fork saját szolgáltatásait érik el, így a fork adatait használják, soha nem a szülőét.

## Írjon olyan alkalmazást, amely túléli a visszaállítást

- **Visszaállítás után a TCP-kapcsolatok már nem élnek.** Egyetlen támogatott folyamat sem őrzi meg a felépített kapcsolatokat, ezért minden tartós kapcsolatnak (adatbázis-kapcsolatkészletek, websocketek, üzenetsorok) kezelnie kell az `ECONNRESET` hibát, és újra kell csatlakoznia.
- Használjon olyan kapcsolatkészlet-könyvtárakat, amelyek automatikusan újracsatlakoznak.
- Építsen be biztonsági hálót a könyvtárak belsejéből érkező, elavult socket okozta hibákra, például `uncaughtException` kezelőt Node.js-ben.
- Ne módosítsa az újraindítási szabályokat. Ezeket a rendszer automatikusan kezeli.
- A többi szolgáltatáshoz a szolgáltatás nevével csatlakozzon, ne Docker DNS-nevekkel.

A [heartbeat sablon](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) referencia-megvalósítás.

## Kapcsolódó oldalak

- [A Rediacc szabályai](/hu/docs/rules-of-rediacc)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Adattárak](/hu/docs/repositories)
- [Élő átköltöztetés (oktatóanyag)](/hu/docs/tutorial-live-migration)
