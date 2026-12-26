---
title: Fiókkezelés
description: Szervezetek, tagok, szerepkörök és csapatok a Rediaccban.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: hu
sourceHash: "150de50f3b9d6cab"
---

# Fiókkezelés

Egy fiók regisztrálásakor automatikusan létrejön egy szervezet. A szervezet a legfelső szintű keret: ide tartoznak a gépek, az adattárak, az előfizetések és a közös munkára meghívott emberek. Minden fiókhoz pontosan egy szervezet tartozik, és minden csapat és erőforrás ehhez kapcsolódik. A csomagokról, a számlázásról és a licencelésről az [Előfizetés és licencelés](/hu/docs/subscription-licensing) oldal szól.

![Registration Flow](/img/account-registration-flow.svg)

## Szervezetek

Minden szervezetnek egyedi neve van (alapértelmezés szerint a tulajdonos e-mail-címe), van egy előfizetése és egy alapértelmezett csapata, amelyhez minden tag automatikusan csatlakozik. Az új fiókok a Free csomaggal indulnak. A regisztrációkor választott adatrégió végleges, és a portálon a régiót jelző címke mutatja. Lásd [Adatrégiók](/hu/docs/data-regions).

## A csomagok korlátai

Minden csomag meghatározza, hány licencet tartalmaz egy előfizetés, és milyen korlátok következnek ebből. Egy licenc legfeljebb 5 gépre érvényes. Hogy hogyan számít egy gép, azt a [Gépek és fürtök](/hu/docs/subscription-licensing-slots) oldal írja le.

| Csomag | Licencek | Gépek | Adattárméret (GB) | Létrehozások havonta | Felhasználók | Adattárak | CPU gépenként |
|---|---|---|---|---|---|---|---|
| Free licenc | 1 | Bármennyi | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1–{{limit:PROFESSIONAL.floatingMax}} | 5 licencenként | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} licencenként | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1–{{limit:BUSINESS.floatingMax}} | 5 licencenként | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} licencenként | Nincs korlát | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} és több | 5 licencenként | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} licencenként | Nincs korlát | Nincs korlát | Nincs korlát |

Az Enterprise csomag adattárméretre és havi létrehozásokra vonatkozó értékei alapértékek, amelyeket egy Enterprise árajánlat megemelhet. Az árak az [árak oldalon](/hu/pricing) találhatók.

## Tagok és szerepkörök

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Szerepkör | Jogosultságok |
|---|---|
| Tulajdonos | Teljes irányítás: számlázás, tulajdonjog átadása, minden tag és csapat |
| Adminisztrátor | Tagok meghívása és eltávolítása, csapatok kezelése, API-tokenek visszavonása |
| Tag | A szervezet adatainak megtekintése, API-tokenek létrehozása, a hozzárendelt csapatok használata |

A számlázást csak a tulajdonos kezeli: csomag indítása, a számlázási profil módosítása, magasabb csomagra váltás vagy felmondás. A felmondott csomag a már kifizetett időszak végéig működik, utána a fiók a Free csomagra kerül. Lásd [Felmondás és elállás](/hu/docs/subscription-licensing#cancelling-and-withdrawing).

### Tag meghívása

1. Nyissa meg a portálon a **Szervezet > Tagok** oldalt.
2. A **Tag meghívása** résznél adja meg a munkahelyi e-mail-címet.
3. Válassza a **Meghívó küldése** gombot. A meghívó elfogadásig függőben marad.

A függőben lévő meghívók beleszámítanak a csomag felhasználói korlátjába. Egy tag eltávolításakor az API-tokenjei és a konfigurációtárhoz tartozó tokenjei azonnal érvénytelenné válnak.

## Csapatok

A csapatok a szervezeten belül határolják el az erőforrásokat. Minden szervezet egy alapértelmezett csapattal indul.

![Team Structure](/img/account-team-structure.svg)

| Csapatszerepkör | Jogosultságok |
|---|---|
| Csapatadminisztrátor | Csapattagok hozzáadása és eltávolítása |
| Tag | A csapat erőforrásainak használata |

A szervezet tulajdonosa és adminisztrátorai minden csapathoz hozzáférnek akkor is, ha nem tagjai.

## Kapcsolódó oldalak

- [Fiókbiztonság és API](/hu/docs/account-security)
- [Előfizetés és licencelés](/hu/docs/subscription-licensing)
- [Delegációs tanúsítványok](/hu/docs/license-chain-delegation)
- [Portálértesítések és e-mail-értesítések](/hu/docs/portal-notifications)
