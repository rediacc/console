---
title: "Hideg pillanatképek"
description: "Állítson le egy adattárat a befagyasztás idejére, hogy a tárolt lemezkép alkalmazásszinten konzisztens legyen. Az is kiderül, mit utasít el a hideg futás."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: hu
sourceHash: "2836918c2216fdac"
---

# Hideg pillanatképek

A forró pillanatkép összeomlás-konzisztens: az áramszünet utáni állapot, leállás nélkül. A legtöbb adatbázis és üzenetsor ebből helyre tud állni. A hideg pillanatkép a befagyasztás előtt leállítja az adattár konténereit, így az alkalmazás előzetes helyreállítás nélkül nyitja meg a lemezképet. Ennek a garanciának az ára egy rövid leállás.

```bash
rdc backup snapshot my-app --cold
```

## Mit csinál a hideg futás

Minden kiválasztott adattárnál:

1. Leállítja a konténereit a Rediaccfile `down()` hookjával.
2. Lemezre írja az adattárat.
3. Ellenőrzi, hogy a konténerek leálltak-e.
4. Azonnali, adott időpontbeli másolatot készít az adattárról.
5. Újra elindítja a konténereket.

A feltöltés csak akkor kezdődik, amikor már minden adattár újra fut. A leállás a leállításból és az indításból áll, és nem nő az adattár méretével, mert a másolat mérettől függetlenül ugyanannyi idő alatt készül el. A futó konténerek nélküli adattárról leállás nélkül készül pillanatkép.

A leállítás és indítás jellemző ideje adattáranként: kis adattárnál 5-15 mp, gyorsítótárat használó webalkalmazásnál 20-45 mp, adatbázist, üzenetsorokat és levelezést futtató adattárnál 60-120 mp. Az adattárak párhuzamosan indulnak újra, ezért a futás teljes ideje a gazdagéptől függ.

## Mit utasít el a hideg futás

A hideg futás soha nem vált csendben forróra.

- **Le nem állt konténerek.** A rendszer elutasítja az adattárat. Ha a leállás nem igazolható, az le nem álltnak számít.
- **Olvashatatlan licenc.** Az ilyen adattárat a futás leállítás nélkül kihagyja. Ha egyik licenc sem olvasható, a rendszer még bármilyen leállítás előtt elutasítja a futást.
- **Második hideg futás ugyanazon a datastore-on.** A foglalt zárolás azonnal elutasítja.

Ha a futás megszakad, miközben a konténerek állnak, a rendszer kilépés előtt újraindítja őket, ha pedig maga a futás is megszűnt, a gép helyreállítási folyamata indítja újra a konténereket.

## Az eredmény ellenőrzése

Ha az `up()` a pillanatkép után hibával leáll, a konténerek közvetlenül újraindulnak, és egy felügyelő folyamat addig próbálkozik, amíg el nem indulnak, az újraindítási szabályuktól függetlenül.

1. Futtassa az `rdc machine status <machine> --containers` parancsot, és vesse össze az eredményt a várt konténerekkel.
2. Olvassa el a futás utolsó naplósorát: `Cold backup: post-snapshot restart summary`. A nem üres `failed_repos` megnevezi az átvizsgálandó adattárakat.

## Egymásba csúszó ütemezések

Ha egy futás tovább tart, mint az ütemezési időköz, nem kerül mögé újabb a sorba. A futás közben bekövetkező időzítő-jelzések elvesznek, riasztás és pótlás nélkül, és a `Persistent=true` sem játssza le őket újra. A `systemctl show <unit> -p ActiveEnterTimestamp` paranccsal ellenőrizze, ha egy szolgáltatás a vártnál régebb óta van indulási állapotban. Ha minden ciklusnak le kell futnia, az `OnCalendar` helyett használja az `OnUnitInactiveSec` beállítást: ez minden futást az előző vége után indít, és így a futás napszaka elcsúszhat.

## Forró vagy hideg

| | Forró | Hideg |
|---|-----|------|
| Konzisztencia | Összeomlás-konzisztens | Alkalmazásszinten konzisztens |
| Leállás | Nincs | Leállítás és indítás adattáranként |
| Gyakoriság | Óránként vagy sűrűbben | Naponta vagy hetente |

Mindkettő ugyanabba a darabtárba ír, és az az adat, amely mindkettőben megvan, csak egyszer tárolódik. Egy adattárnak lehet óránkénti forró és heti hideg stratégiája is. A stratégiákról az [Ütemezett biztonsági mentések](/hu/docs/backup-restore-schedules) oldalon olvashat.

## Kapcsolódó oldalak

- [Mentési pillanatképek](/hu/docs/backup-restore-snapshots)
- [Automatikus indítás és helyreállítás](/hu/docs/autostart-recovery)
