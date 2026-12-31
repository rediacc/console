---
title: "Takarítás"
description: "Az árva datastore-maradványok, az ismeretlen adattár-lemezképek és a helyi konfiguráció maradványainak eltávolítása lemezterület felszabadításához és a következetes állapothoz."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: hu
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Takarítás

A takarítás (pruning) eltávolítja azt az állapotot, amelyhez már nem tartozik élő erőforrás. Két parancs két hatókört fed le, és bármelyik a másik nélkül is futtatható. Mindkettő alapértelmezetten végrehajtja a módosításokat, ezért először futtassa `--dry-run` kapcsolóval. A próbafutás semmit sem ír, sem a gépre, sem a konfigurációba.

| Parancs | Mit takarít |
|---|---|
| `rdc machine prune <machine>` | A gép datastore-jának maradványait, és választhatóan az árva vagy ismeretlen adattár-lemezképeket |
| `rdc config prune` | A helyi konfiguráció maradványait: tanúsítvány-gyorsítótár, lejárt archívumok, lógó hivatkozások |

A darabtárban lévő pillanatképeket ez nem takarítja. Ezeket a kiszolgáló törli egy [megőrzési irányelv](/hu/docs/backup-restore-retention) alapján. Élő adattárakon belüli hely felszabadításához használja az [`rdc repo trim`](/hu/docs/repositories-storage#reclaim-space-with-trim) parancsot.

## Gép takarítása

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Az alapfutás a törölt adattárak maradványait takarítja el: üres csatolási könyvtárakat, elavult zárolófájlokat, megszakadt mentési futásokból maradt pillanatképeket, árva VS Code-sandboxokat, árva tűzfalláncokat és a már nem aktív adattárak árva SSH `authorized_keys` bejegyzéseit. Egyes kategóriák felfednek másokat, ezért egy második futás az így előkerülteket is eltávolítja. Tiszta datastore-nál a próbafutás ezzel ér véget: `No orphaned resources found. Datastore is clean.`

### Adattár-lemezképek törlése

Két, külön megadható kapcsoló az adattár-lemezképeket is törli. Mindkettő előbb ellenőriz: a gépen csatolt vagy futó adattárat jelenti és kihagyja, ezt a `--force-delete-mounted` írja felül.

- Az `--orphaned-repos` durva. Töröl minden olyan lemezképet, amelyet a `~/.config/rediacc/` egyetlen konfigurációs fájlja sem nevez meg, a más eszközökkel készített forkokat is.
- A `--prune-unknown` célzott, ez a rendszeres takarításhoz ajánlott. Csak azokat a lemezképeket törli, amelyek e konfigurációs fájlok egyikében sem szerepelnek, és a gép állapottükrében nincs forkjelölésük.

A valamelyik konfigurációban megnevezett lemezkép soha nem törlődik, és az a lemezkép sem, amelyből egy konfigurált fork származik. Egy ilyen szülő lemezképének eltávolításához előbb törölje a forkjait: a futás megnevezi őket. A törölt adattár lemezképe csak azon a gépen törlődik, amelyen az adattárat törölték. Más gépen megmarad, bármit mondjon is a `--force` vagy a `--grace-days`, a futás pedig megnevezi a parancsot, amely ott törli: `rdc repo admin orphan delete <guid>@<machine>`. Ugyanez érvényes, ha az archivált bejegyzés nem mondja meg, hol törölték az adattárat. A `--force` csak az archivált lemezképek türelmi idejét zárja le. Egyetlen kérdést sem hagy ki. A fiókkiszolgálón tárolt konfigurációnál a rendszer a kiszolgálón lévő példányt és a helyi fájlt is beolvassa, így a még fel nem töltött helyi módosítás is számít. Ha egy konfiguráció nem olvasható, a rendszer elutasítja a futást, a `--force` kapcsolóval is, és a parancs nullától eltérő kóddal lép ki.

Közvetlenül minden törlés előtt a rendszer újra beolvassa a gépet és az összes konfigurációt. Az időközben felcsatolt, visszaállított vagy regisztrált lemezkép kimarad, és a futás megmondja, miért. Ha menet közben egy konfiguráció már nem olvasható, a futás leáll, jelenti, mit törölt és mit hagyott meg, JSON formátumban is, és 1-es kóddal lép ki.

A webkonzolon és az `rdc serve` parancson keresztül a futás csak egy konfigurációt olvas be. Felsorolja azokat a lemezképeket, amelyeket maga ez a konfiguráció archivált, és egyet sem töröl. A törlésükhöz futtassa a parancsot az `rdc` eszközzel egy számítógépen.

### Ismeretlen lemezképek törlése a `--prune-unknown` kapcsolóval

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Az állapottükör létezése előtt létrehozott és azóta újra nem csatolt adattárak `unknown` állapotúként jelennek meg az `rdc repo list -m` listájában, bármik is legyenek. Törlés előtt nézze át a próbafutást.

Ha egy forkot az `rdc repo up` paranccsal indít el, a rendszer feljegyzi, hogy az fork, és a `--prune-unknown` soha nem töröl feljegyzett forkot. Így csak olyan adattár indítható, amelyet valamelyik konfiguráció megnevez. Az eredeti adattárat csak olyan konfiguráció védi, amelyet ez a számítógép be tud olvasni. Ha a listán szereplő valamelyik lemezkép egy másik számítógépen lévő konfigurációhoz tartozik, itt ne futtassa a parancsot `--dry-run` nélkül: a futás törölheti azt a lemezképet.

A futás felsorolja minden lemezkép GUID-ját, méretét és korát, valamint a beolvasott konfigurációkat. A más számítógépeken lévő konfigurációk nincsenek köztük, ezért a listán olyan lemezkép is szerepelhet, amelyet valamelyikük használ.

### Amit a push műveletek megtartottak, annak eltávolítása

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Egy másik gépre küldött push mindkét gépen megtart egy másolatot a lemezképről, így a következő push csak a különbséget küldi el. A `--push-bases` felsorolja ezeket a másolatokat, és semmi mást nem távolít el. Csak olyan másolat törlődik, amely biztosan ilyen: a gépen vagy valamelyik konfigurációban nyoma van a pushnak. Az a másolat, amelyet valaki alkalmazásként megnyitott, megmarad, és megmarad minden, amiben a futás nem biztos. Előbb felsorolja a felszabadítható helyet, és rákérdez. Ezeknek az alkalmazásoknak a következő pushja egyszer a teljes lemezképet elküldi. A mesterséges intelligencia és a webkonzolban indított futás csak a listát kapja meg. A törölt tároló mindkét gépről magával viszi a másolatait, és megmondja, melyeket tartotta meg valamelyik gép. Ezeket később a `--push-bases` távolítja el.

## Konfiguráció takarítása

Az `rdc config prune` csak a helyi konfigurációs fájlon dolgozik, SSH nélkül. Három csoportot takarít:

1. **Tanúsítvány-gyorsítótár bejegyzései**, amelyek adattára, gépe vagy GUID-ja már nincs a konfigurációban.
2. **Lejárt archivált adattárak**, amelyeket több mint 90 napja töröltek, ha a konfiguráció egy másik bejegyzésében ugyanaz a lemezkulcs szerepel. Az a bejegyzés, amely egy lemezkulcs egyetlen másolatát őrzi, megmarad, bármilyen régi is, és a parancs megnevezi. A fiatalabb bejegyzések a hátralévő napokkal együtt jelennek meg.
3. **Lógó hivatkozások**: már nem létező stratégiához kötött gép, és már nem létező adattárat megnevező stratégiaszűrők. Egy mentési stratégia `--include` listájában szereplő adattár csak akkor kerül ki a listából, ha törölték, vagy rákérdezés után, mert egy átnevezett alkalmazás különben elveszítené a mentését. Ha az új neve biztosan ismert, a lista követi azt. A lista utolsó neve mindig megmarad, mert az üres lista az összes eredetit jelenti.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Kapcsoló | Hatás |
|------|--------|
| `--purge-archived` | Töröl minden archivált adattárat a lemezkulcsával együtt, a korától függetlenül. Ezeknek az adattáraknak a mentéseit ezután nem lehet megnyitni. A parancs mindegyiket felsorolja, megjelöli azokat, amelyek egy kulcs egyetlen másolatát őrzik, és egy személytől a bejegyzések számának beírását kéri. Az ügynököket elutasítja |
| `--orphan-repos` | Az egyetlen gépre sem helyezett adattárbejegyzéseket az archívumba helyezi. Mindegyik megtartja a lemezkulcsát és az adattár titkait. Egy AI ezt csak egy személy jóváhagyásával teheti meg. Előbb futtassa az `rdc config reconcile` parancsot |
| `--gone-machine-repos` | Archiválja a konfigurációban már nem szereplő gépre helyezett bejegyzéseket. Csak ezt a csoportot választja ki |

Az aktív erőforrásokhoz, a hitelesítő adatokhoz, a fiókblokkhoz és az ismert gazdagépekhez soha nem nyúl.

## Biztonság

- **Több konfiguráció.** Mindkét kapcsoló a számítógép minden konfigurációs fájlját beolvassa, így a `production.json` fájlban lévő adattár megmarad, ha a takarítás a `staging.json` alapján fut. Elavult konfigurációnál ez a védelem elvész.
- **Archivált bejegyzések.** Az `--archive-config` kapcsolóval eltávolított adattár az `rdc repo admin archive restore <guid>` paranccsal visszaállítható. 90 nap után mindkét takarítóparancs törli a bejegyzést, kivéve, ha az a lemezkulcsa egyetlen másolatát őrzi. Az ilyen bejegyzés csak akkor törlődik, ha egy személy véglegesen törli az `rdc repo admin archive purge <guid>` paranccsal.
- **A lemezképek türelmi ideje.** Mindkét kapcsoló 7 napig azon a gépen hagyja, amelyen törölték, az archivált adattár lemezképét, hacsak nem adja meg a `--force` kapcsolót. A `--grace-days` elsőbbséget élvez a `defaults.pruneGraceDays` beállítással szemben, az pedig a 7 nappal szemben. Az alapértéket az `rdc config field set --pointer /defaults/pruneGraceDays --new 14` paranccsal állíthatja be. Ez nem rövidíti le a 90 napot. Ha a számítógép és a gép órája eltér, a korábbi időpont számít.
- **Teljes gépek és datastore-ok.** Az `rdc machine deprovision` és az `rdc datastore delete` parancsot a rendszer elutasítja, amíg van bennük olyan lemezkép, amelyet az aktuális konfiguráció nem nevez meg, amíg egy törölt alkalmazást még ott tartanak, vagy ha a lemezképek nem listázhatók. A `--force` ezen nem változtat. A már nem létező vagy nem válaszoló gépet az `rdc machine remove` paranccsal veheti ki a konfigurációból. Ez a parancs semmit sem semmisít meg.

## Kapcsolódó oldalak

- [Megőrzés és tárhely](/hu/docs/backup-restore-retention)
- [Adattárak](/hu/docs/repositories)
- [Biztonsági mentés letöltése](/hu/docs/backup-download)
