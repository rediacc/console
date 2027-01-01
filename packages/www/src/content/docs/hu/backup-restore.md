---
title: "Biztonsági mentés és visszaállítás"
description: "Készítsen pillanatképeket titkosított adattárakról darabtárba, ahol csak a megváltozott cellák töltődnek fel, és minden pillanatkép közvetlenül visszaállítható, vagy tartson másolatot egy másik gépen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: hu
sourceHash: "0d2da61a5cca09fd"
---

# Biztonsági mentés és visszaállítás

A Rediacc biztonsági mentést készít a titkosított adattárakról, és ugyanazon vagy egy másik gépen visszaállítja őket. A gépet csak titkosított adat hagyja el, a visszaállításhoz pedig az adattár konfigurációban tárolt lemezkulcsa szükséges.

Két, egymástól független út van. Az egyik úton mentett adattárról a másik úton nem készül mentés.

| Út | Parancs | Mire való |
|------|---------|-----|
| Pillanatképek darabtárba | `rdc backup snapshot` | Előzmények, amelyekhez vissza lehet térni. Ez a fő út |
| Másolat egy másik gépen | `rdc repo push`, `rdc repo pull` | A jelenlegi állapot saját kézben lévő hardveren. Nem kell felhőfiók |

## Pillanatkép készítése

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Az első futás minden kiírt cellát feltölt. A későbbi futások csak a tárban még nem lévő cellákat töltik fel, és minden pillanatkép közvetlenül visszaállítható, növekmények lánca nélkül. A pillanatképekhez a gépről elérhető fiókkiszolgáló és licencelt adattár kell; ezek nélkül a parancsot a rendszer elutasítja, a `--dry-run` változatot is. Lásd: [Pillanatképek](/hu/docs/backup-restore-snapshots).

## Visszaállítás

Az `rdc backup restore` egy mentésből működő adattárat készít. Ugyanez a parancs való a darabtárban lévő mentésekhez és ahhoz a másolathoz is, amelyet egy push hagyott egy gépen.

**A helyreállítás első szabálya:** Soha ne dolgozzon az ügyfél egyetlen példányán. Először készítsen másolatot, és új helyre állítson vissza.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. A teljes pillanatkép-azonosítókat az `rdc backup manifests my-app -o json` paranccsal listázza ki; a táblázat rövid alakot mutat. A listában az adattár forkjainak pillanatképei és az adattár korábbi gépein készült pillanatképek is szerepelnek, mindegyik az adattárával és a gépével.
2. Válassza ki az időpontot az `--at` kapcsolóval, amely pillanatkép-azonosítót vagy RFC 3339 szerinti időt fogad el. Időpont megadásakor ennek az adattárnak az a legújabb pillanatképe számít, amely ezen a gépen, akkor vagy korábban készült. Ha nincs ilyen korábbi pillanatkép, a parancs elutasítja az időpontot. Mielőtt bármit beolvasna, a visszaállítás kiírja, melyik adattárból, gépről és időpontból származik a pillanatkép. Ha a pillanatkép másik adattáré, például egy forké, előbb rákérdez, terminál nélkül pedig leáll.
3. Nevezze el az eredményt az `--as` kapcsolóval. Az új néven történő visszaállítás semmit sem ír felül, a már létező nevet pedig a parancs elutasítja.
4. Az `--up` hozzáadásával az átvitel után telepítheti is az adattárat.

Mielőtt bármit elhelyezne, a visszaállítás próbaképpen megnyitja az összeállított lemezképet a konfigurációban lévő lemezkulcs segítségével. Hiba esetén semmit sem helyez el, és a letöltést megtartja az újrapróbáláshoz. Az `--allow-unopenable` a lemezkulcs megváltoztatása előtti lemezképet is elhelyezi.

A Rediaccban tárolt titkokat a visszaállítás nem hozza vissza: hagyja el az `--up` kapcsolót, állítsa be őket újra az `rdc repo secret set <repo> --key <KEY> --value - --current ""` paranccsal, majd indítsa el az adattárat az `rdc repo up <repo>` paranccsal. Lásd: [Adattár titkai](/hu/docs/repositories-secrets).

| Kapcsoló | Hatás |
|------|--------|
| `--from <storeId>` | Egyetlen megnevezett tárat olvas, tartalék nélkül. Lásd: [Mentési célhelyek](/hu/docs/backup-destinations) |
| `--any-stream` | Az `--at` mellett a forkok és más gépek mentéseit is listázza, és megkérdezi, melyiket használja. Terminál nélkül a parancs kiírja a listát és leáll, pillanatkép-azonosítóval pedig a kapcsoló megerősíti, hogy másik adattárra gondol |
| `--path <file-or-dir>` | Csak az adott útvonalat állítja vissza, az `--at` mellett |
| `--to <dir>` | A `--path` mellett: hová helyezze |
| `--no-seed` | Minden darabot a tárból tölt le, ami bizonyítja, hogy a tár olvasható |
| `--salvage` | Az elveszett darabokon túl is folytatja, az `--as` mellett. Lásd: [Ellenőrzés és javítás](/hu/docs/backup-restore-verify) |

A [konfigurációtár](/hu/docs/config-storage) egy friss gépen is visszahozza a lemezkulcsot.

Egy mentés csak az adattára lemezkulcsával nyílik meg, és a fiókban ez soha nincs meg olvasható formában. A lemezkulcs annak a munkaállomásnak a konfigurációjában van, amelyen az adattár létrejött.

- **Konfigurációtárral.** Futtassa az `rdc auth login`, majd az `rdc vault enable` parancsot, adja hozzá az új gépet, és végezze el a visszaállítást. A tárat egy feloldókulcs vagy a helyreállítási kód nyitja meg.
- **Konfigurációtár nélkül.** Másolja a régi munkaállomás konfigurációs fájlját, vagy annak biztonsági másolatát, a konfigurációs könyvtárba, és nevezze meg a `--config <name>` kapcsolóval. Ha nem maradt másolat, a mentéseket senki sem tudja megnyitni. Az `rdc vault enable` ezt megelőzi, ha még az elvesztés előtt lefuttatták.

## Megőrzés

A kiszolgáló az adattár leszármazási vonalára vonatkozó megőrzési irányelv szerint törli a pillanatképeket. Ilyet az `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4` paranccsal adhat meg. A szabályokról, előnézetekről és a késleltetett törlésről a [Megőrzés és tárhely](/hu/docs/backup-restore-retention) oldalon olvashat.

## Üzemeltetett mentési tárhely

A portál Tárhely oldala (`/account/backup-storage`) az üzemeltetett mentés felhasználását mutatja a csomag keretéhez képest, valamint az azt használó adattárakat. Free licences gépen nincs üzemeltetett mentés. Ha túllépi a keretet, a meglévő mentések megmaradnak, az új feltöltések pedig le vannak tiltva, amíg a felhasználás le nem csökken, vagy a csomag kerete meg nem nő.

## Ebben a részben

- [Pillanatképek](/hu/docs/backup-restore-snapshots): működés, költség és korlátok.
- [Hideg pillanatképek](/hu/docs/backup-restore-cold): alkalmazáskonzisztens futások.
- [Gépek közötti másolás](/hu/docs/backup-restore-machine-copy): push, pull és átköltöztetés.
- [Megőrzés és tárhely](/hu/docs/backup-restore-retention): irányelv, késleltetett törlés, felhasználás.
- [Ellenőrzés és javítás](/hu/docs/backup-restore-verify): fokozatok, a lemezkulcs ellenőrzése, mentőmód.
- [Kritikus szintű mentések](/hu/docs/backup-restore-critical): célok, hookok, cellaméret.
- [Ütemezett mentések](/hu/docs/backup-restore-schedules): stratégiák és időzítők.

## Kapcsolódó oldalak

- [Mentési célhelyek](/hu/docs/backup-destinations)
- [Mentés letöltése](/hu/docs/backup-download)
- [Takarítás](/hu/docs/pruning)
