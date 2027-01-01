---
title: "Az élő átköltöztetés szabályai"
description: "Ez a verzió nem menti el a konténerek memóriáját: mit tesz a --checkpoint, és mit jelent ez egy alkalmazás számára."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: hu
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Az élő átköltöztetés szabályai

> Ez a verzió a futó konténerek memóriáját sem nem menti el, sem nem állítja vissza. Minden alkalmazás a saját lemezéről indul.

| Parancs | Hatás |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Ez a verzió elutasítja. Az alkalmazás a saját lemezéről indul. |
| `rdc repo up <repo> --skip-checkpoint` | Ebben a verzióban nincs hatása: az alkalmazás mindig a saját lemezéről indul. |
| `renet hub start --checkpoint` és a címke `rediacc.hub.checkpoint` | Ebben a verzióban nincs hatása: a tétlen konténer eltávolításra kerül, a munkaterülete pedig megmarad. |
| A `rediacc.checkpoint=true` címke | Ebben a verzióban nincs hatása: semmit sem ment el, és nem ad a konténernek többletjogokat. Az alkalmazás indítása ezt jelzi. |

## Mit jelent ez egy alkalmazás számára

- **A memória a leállítással elvész.** Amit egy konténer csak a memóriában tart, az leállítás, átköltöztetés vagy másik gépen való indítás után eltűnik, és a fork sem kapja meg. Aminek meg kell maradnia, azt tartsa köteten.
- **A kapcsolatok is megszakadnak.** Minden tartós kapcsolatnak (adatbázis-kapcsolatkészletek, websocketek, üzenetsorok) magától újra kell csatlakoznia. Használjon olyan könyvtárakat, amelyek ezt megteszik.
- **Egy futó alkalmazás másolata** azt tartalmazza, ami abban a pillanatban a lemezen van, mint egy áramszünet után. Ha mindent tartalmazó másolatra van szüksége, előbb állítsa le az alkalmazást.
- **Jogosultságok.** Az a szolgáltatás, amelynek saját magának van szüksége egy capabilityre, például a `NET_ADMIN` capabilityre, azt a compose-fájljában a `cap_add` alatt adja meg. Hogy melyek elfogadottak, azt a [Capability-címkék](/hu/docs/services-privileges#capability-labels) rész írja le.
- **Az újraindítási szabályokat** a rendszer automatikusan kezeli. Ne módosítsa őket.
- **Címek.** A többi szolgáltatáshoz a szolgáltatás nevével csatlakozzon, ne Docker DNS-nevekkel.

## Korábbi verzió által elmentett memória

Egy alkalmazás még tartalmazhat olyan memóriát, amelyet egy korábbi verzió mentett el. A következő indítás nem használja fel: a köteten belül félreteszi, és az alkalmazás a saját lemezéről indul. Az indítás megnevezi azt a parancsot, amely törli.

## Kapcsolódó oldalak

- [A Rediacc szabályai](/hu/docs/rules-of-rediacc)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Adattárak](/hu/docs/repositories)
- [Élő átköltöztetés (oktatóanyag)](/hu/docs/tutorial-live-migration)
