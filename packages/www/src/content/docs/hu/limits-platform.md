---
title: Támogatott rendszerek és ellenőrzőpont-korlátok
description: Támogatott operációs rendszerek, kernelkövetelmények, valamint az ellenőrzőpont és a visszaállítás korlátai.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: hu
sourceHash: "1915c8ae616f4a08"
---

# Támogatott rendszerek és ellenőrzőpont-korlátok

A távoli gépeken az alábbi, CI-ben tesztelt rendszerek egyikének és **6.1-es vagy újabb** kernelnek kell futnia. A beállítás a régebbi kerneleket egyértelmű hibával elutasítja. A lista megegyezik a [Követelmények](/hu/docs/requirements) oldallal.

## Támogatott operációs rendszerek

| Operációs rendszer | Minimális verzió | Alapértelmezett kernel |
|---|---|---|
| Ubuntu | 24.04 LTS (ajánlott) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

A 6.1-es kernel olyan tárolási fejlesztéseket hoz, amelyek a nagy datastore-oknál számítanak, és szükséges az adattárakat elválasztó hálózati elkülönítéshez. A Rocky Linux 10 és a RHEL 10 nem támogatott, mert az alapkernelük egy, a Rediacc számára szükséges tárolási modul nélkül érkezik. Az Oracle Linux 10 azért működik, mert az Unbreakable Enterprise Kernel tartalmazza.

Mind az öt rendszer biztosítja a Rediacc számára szükséges kernelfunkciókat, a cgroups v2-t is beleértve. A Landlock kötelező: a Rediacc elutasítja az adattárkulccsal futó shelleket és átviteleket, ha a sandbox-ellenőrzés nem jelzi elérhetőnek. Négy rendszer alapértelmezés szerint engedélyezi a Landlockot. Az Oracle Linux 10 esetében hozzá kell adni a rendszerindítási `lsm=` listához. Lásd: [Követelmények](/hu/docs/requirements).

## Az ellenőrzőpont és a visszaállítás korlátai

A CRIU-val végzett élő átköltöztetésnek ezek a korlátai:

- **Külön engedélyezendő.** Csak a `rediacc.checkpoint=true` címkéjű konténerekről készül ellenőrzőpont. Az adatbázisok és az állapot nélküli szolgáltatások visszaállításkor frissen indulnak.
- **Kernel.** Linux 6.1 vagy újabb mindkét gépen.
- **Gazdagép-hálózat.** Az egyéni hálózati beállítású konténerekről nem készíthető ellenőrzőpont.
- **Memória.** Az ellenőrzőpont akkora, mint a folyamat rezidens memóriája. A 4 GB-ot gyorsítótárazó folyamat 4 GB-os ellenőrzőpontot hoz létre.
- **TCP-kapcsolatok.** Az aktív kapcsolatok nem maradnak meg. A visszaállított folyamat lezárt socketeket lát, és újra kell csatlakoznia.
- **Élő fork ugyanazon a gépen.** Az `rdc repo fork <name> --tag <tag> --checkpoint`, majd az `rdc repo up` a szülő futása közben is működik. A visszaállított folyamatok a szülő címeiről a fork saját címeire irányulnak át, és egy visszaállított TCP-kapcsolat első újrahasználata még mindig sikertelen.

## Kapcsolódó oldalak

- [Követelmények](/hu/docs/requirements)
- [Korlátok és kvóták](/hu/docs/limits)
